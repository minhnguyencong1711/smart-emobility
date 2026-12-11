import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import {
  BARRIER_GATE_PORT,
  type IBarrierGatePort,
} from '../../infrastructure/adapters/hardware.ports';
import type {
  RecoverChargingDto,
  ReserveParkingDto,
  StartChargingDto,
} from './dto/parking-charging.dto';
import { getNominalKw, toSessionDto } from './parking-charging.mapper';
import { ParkingChargingRepository } from './parking-charging.repository';

@Injectable()
export class ParkingChargingService {
  constructor(
    private readonly repo: ParkingChargingRepository,
    @Inject(BARRIER_GATE_PORT) private readonly gatePort: IBarrierGatePort,
  ) {}

  listChargingPoints() {
    return this.repo.listChargingPoints();
  }

  async getActiveSession(userId: string) {
    const session = await this.repo.findLatestSessionByUser(userId);
    return session ? toSessionDto(session) : null;
  }

  private async promoteReservedBayToOccupied(
    tx: {
      mobilityHub: {
        findUnique: (args: { where: { id: string } }) => Promise<{
          id: string;
          coreBaysTotal: number;
          coreBaysOccupied: number;
          bufferBaysTotal: number;
          bufferBaysOccupied: number;
          reservedInboundBays: number;
        } | null>;
        update: (args: {
          where: { id: string };
          data: {
            coreBaysOccupied?: number;
            bufferBaysOccupied?: number;
            reservedInboundBays?: number;
          };
        }) => Promise<unknown>;
      };
    },
    hubId: string,
  ) {
    const hub = await tx.mobilityHub.findUnique({ where: { id: hubId } });
    if (!hub) return;

    const freeCore = hub.coreBaysTotal - hub.coreBaysOccupied;
    const incCore = freeCore > 0 ? 1 : 0;
    const incBuf = freeCore === 0 ? 1 : 0;
    await tx.mobilityHub.update({
      where: { id: hub.id },
      data: {
        coreBaysOccupied: hub.coreBaysOccupied + incCore,
        bufferBaysOccupied: hub.bufferBaysOccupied + incBuf,
        reservedInboundBays: Math.max(0, (hub.reservedInboundBays ?? 0) - 1),
      },
    });
  }

  async reserveBay(userId: string, dto: ReserveParkingDto) {
    return this.repo.runTransaction(async (tx) => {
      const active = await tx.parkingChargingSession.findFirst({
        where: { userId, parkingStatus: { in: ['RESERVED', 'CHECKED_IN'] } },
      });
      if (active) {
        throw new ConflictException(
          'You already hold an active parking reservation. Cancel or exit before booking another bay.',
        );
      }

      const bayCode = `BAY-${dto.bayCode}`;
      const bayConflict = await tx.parkingChargingSession.findFirst({
        where: {
          hubId: dto.hubId,
          bayCode,
          parkingStatus: { in: ['RESERVED', 'CHECKED_IN'] },
        },
      });
      if (bayConflict) {
        throw new ConflictException(
          `Bay ${bayCode} is already reserved or occupied. Please choose another bay.`,
        );
      }

      const hub = await tx.mobilityHub.findUnique({ where: { id: dto.hubId } });
      if (!hub) throw new NotFoundException('Selected hub was not found.');

      const freeCore = hub.coreBaysTotal - hub.coreBaysOccupied;
      const freeBuf = hub.bufferBaysTotal - hub.bufferBaysOccupied;
      const availableBays =
        freeCore + freeBuf - (hub.reservedInboundBays ?? 0);
      if (availableBays <= 0) {
        throw new BadRequestException(
          `${hub.shortName} has reached full bay saturation (0 unreserved bays).`,
        );
      }

      await tx.mobilityHub.update({
        where: { id: hub.id },
        data: {
          reservedInboundBays: (hub.reservedInboundBays ?? 0) + 1,
        },
      });

      const created = await tx.parkingChargingSession.create({
        data: {
          id: `pcs-${Date.now()}`,
          reservationId: `PRK-2026-${Math.floor(100 + Math.random() * 899)}`,
          userId,
          hubId: dto.hubId,
          bayCode,
          floor: dto.floor,
          vehicleModel: dto.vehicleModel,
          plateNumber: dto.plateNumber,
          arrivalDate: dto.arrivalDate,
          arrivalTime: dto.arrivalTime,
          durationHours: dto.durationHours,
          ePassCode: `EPASS-VNU-${dto.bayCode}`,
          pinCode: '482-910',
          parkingStatus: 'RESERVED',
          checkedIn: false,
        },
      });

      return toSessionDto(created);
    });
  }

  async cancelActive(userId: string) {
    return this.repo.runTransaction(async (tx) => {
      const session = await tx.parkingChargingSession.findFirst({
        where: { userId, parkingStatus: { in: ['RESERVED', 'CHECKED_IN'] } },
        orderBy: { createdAt: 'desc' },
      });
      if (!session) return { ok: true };

      const hub = await tx.mobilityHub.findUnique({
        where: { id: session.hubId },
      });
      if (hub) {
        await tx.mobilityHub.update({
          where: { id: hub.id },
          data: session.checkedIn
            ? { coreBaysOccupied: Math.max(0, hub.coreBaysOccupied - 1) }
            : {
                reservedInboundBays: Math.max(
                  0,
                  (hub.reservedInboundBays ?? 0) - 1,
                ),
              },
        });
      }

      await tx.parkingChargingSession.update({
        where: { id: session.id },
        data: { parkingStatus: 'CANCELLED', chargingStatus: 'CANCELLED' },
      });
      return { ok: true };
    });
  }

  async checkIn(userId: string) {
    const session = await this.repo.findActiveHoldByUser(userId);
    if (!session) {
      throw new NotFoundException('No active parking reservation to check in.');
    }
    if (session.checkedIn || session.parkingStatus === 'CHECKED_IN') {
      throw new ConflictException(
        `e-Pass ${session.ePassCode} has already been used to check in.`,
      );
    }
    await this.gatePort.openGate(session.hubId, session.ePassCode);

    return this.repo.runTransaction(async (tx) => {
      const claimed = await tx.parkingChargingSession.updateMany({
        where: { id: session.id, checkedIn: false },
        data: { checkedIn: true, parkingStatus: 'CHECKED_IN' },
      });
      if (claimed.count === 0) {
        throw new ConflictException(
          `e-Pass ${session.ePassCode} has already been used to check in.`,
        );
      }

      await this.promoteReservedBayToOccupied(tx, session.hubId);

      return toSessionDto({
        ...session,
        checkedIn: true,
        parkingStatus: 'CHECKED_IN',
      });
    });
  }

  async startCharging(userId: string, dto: StartChargingDto) {
    const session = await this.repo.findActiveHoldByUser(userId);
    if (!session) {
      throw new NotFoundException('No active parking session to attach.');
    }
    const port = await this.repo.findChargingPointById(dto.portId);
    if (port && (port.status === 'ISOLATED' || port.status === 'FAULTY')) {
      throw new ConflictException(
        `Charging port ${port.code} is ${port.status} and cannot start a session.`,
      );
    }

    const kw = getNominalKw(dto.connectorType);
    return this.repo.runTransaction(async (tx) => {
      if (
        session.chargingPortId &&
        session.chargingPortId !== dto.portId
      ) {
        const prevPort = await tx.chargingPoint.findUnique({
          where: { id: session.chargingPortId },
        });
        if (
          prevPort &&
          prevPort.status !== 'ISOLATED' &&
          prevPort.status !== 'FAULTY'
        ) {
          await tx.chargingPoint.update({
            where: { id: prevPort.id },
            data: { status: 'AVAILABLE', currentPowerKw: 0 },
          });
        }
      }

      if (port && port.status !== 'ISOLATED' && port.status !== 'FAULTY') {
        await tx.chargingPoint.update({
          where: { id: port.id },
          data: { status: 'CHARGING', currentPowerKw: kw },
        });
      }

      if (!session.checkedIn) {
        await this.promoteReservedBayToOccupied(tx, session.hubId);
      }

      const updated = await tx.parkingChargingSession.update({
        where: { id: session.id },
        data: {
          checkedIn: true,
          parkingStatus: 'CHECKED_IN',
          chargingPortId: dto.portId,
          chargingPortCode: dto.portCode,
          connectorType: dto.connectorType,
          targetSocPercent: dto.targetSocPercent,
          chargingStatus: 'CHARGING',
          currentKw: kw,
          interruptionReason: null,
        },
      });
      return toSessionDto(updated);
    });
  }

  async tickProgress(userId: string) {
    const session = await this.repo.findActiveHoldByUser(userId);
    if (!session) return null;

    const nextSoc = Math.min(session.targetSocPercent, session.socPercent + 10);
    const done = nextSoc >= session.targetSocPercent;
    return this.repo.runTransaction(async (tx) => {
      if (done && session.chargingPortId) {
        const port = await tx.chargingPoint.findUnique({
          where: { id: session.chargingPortId },
        });
        if (port && port.status !== 'ISOLATED' && port.status !== 'FAULTY') {
          await tx.chargingPoint.update({
            where: { id: port.id },
            data: { status: 'AVAILABLE', currentPowerKw: 0 },
          });
        }
      }

      const updated = await tx.parkingChargingSession.update({
        where: { id: session.id },
        data: {
          socPercent: nextSoc,
          energyDeliveredKwh: +(session.energyDeliveredKwh + 1.45).toFixed(2),
          chargingElapsedMins: session.chargingElapsedMins + 12,
          chargingStatus: done ? 'CHARGING_COMPLETED' : session.chargingStatus,
          currentKw: done ? 0 : session.currentKw,
        },
      });
      return toSessionDto(updated);
    });
  }

  async recoverCharging(userId: string, dto: RecoverChargingDto) {
    const session = await this.repo.findActiveHoldByUser(userId);
    if (!session) {
      throw new NotFoundException('No active charging session found.');
    }
    const kw = getNominalKw(session.connectorType);
    return this.repo.runTransaction(async (tx) => {
      let nextPortId = session.chargingPortId;
      let nextPortCode = session.chargingPortCode;

      if (dto.mode === 'REASSIGN' && dto.newPortCode) {
        const targetPort = await tx.chargingPoint.findUnique({
          where: { code: dto.newPortCode },
        });
        if (
          targetPort &&
          (targetPort.status === 'ISOLATED' || targetPort.status === 'FAULTY')
        ) {
          throw new ConflictException(
            `Charging port ${targetPort.code} is ${targetPort.status} and cannot accept reassigned sessions.`,
          );
        }
        if (session.chargingPortId) {
          const oldPort = await tx.chargingPoint.findUnique({
            where: { id: session.chargingPortId },
          });
          if (
            oldPort &&
            oldPort.status !== 'ISOLATED' &&
            oldPort.status !== 'FAULTY'
          ) {
            await tx.chargingPoint.update({
              where: { id: oldPort.id },
              data: { status: 'AVAILABLE', currentPowerKw: 0 },
            });
          }
        }
        if (targetPort) {
          nextPortId = targetPort.id;
          nextPortCode = targetPort.code;
          await tx.chargingPoint.update({
            where: { id: targetPort.id },
            data: { status: 'CHARGING', currentPowerKw: kw },
          });
        } else {
          nextPortCode = dto.newPortCode;
        }
      } else if (session.chargingPortId) {
        const currentPort = await tx.chargingPoint.findUnique({
          where: { id: session.chargingPortId },
        });
        if (
          currentPort &&
          currentPort.status !== 'ISOLATED' &&
          currentPort.status !== 'FAULTY'
        ) {
          await tx.chargingPoint.update({
            where: { id: currentPort.id },
            data: { status: 'CHARGING', currentPowerKw: kw },
          });
        }
      }

      const updated = await tx.parkingChargingSession.update({
        where: { id: session.id },
        data: {
          chargingStatus: 'CHARGING',
          currentKw: kw,
          chargingPortId: nextPortId,
          chargingPortCode: nextPortCode,
          interruptionReason: null,
        },
      });
      return toSessionDto(updated);
    });
  }

  async stopKeepParking(userId: string) {
    const session = await this.repo.findActiveHoldByUser(userId);
    if (!session) return null;
    return this.repo.runTransaction(async (tx) => {
      if (session.chargingPortId) {
        const port = await tx.chargingPoint.findUnique({
          where: { id: session.chargingPortId },
        });
        if (port && port.status !== 'ISOLATED' && port.status !== 'FAULTY') {
          await tx.chargingPoint.update({
            where: { id: port.id },
            data: { status: 'AVAILABLE', currentPowerKw: 0 },
          });
        }
      }
      const updated = await tx.parkingChargingSession.update({
        where: { id: session.id },
        data: { chargingStatus: 'CHARGING_COMPLETED', currentKw: 0 },
      });
      return toSessionDto(updated);
    });
  }

  async exitHubReleaseBay(userId: string) {
    const session = await this.repo.findActiveHoldByUser(userId);
    if (!session) return null;
    return this.repo.runTransaction(async (tx) => {
      if (session.chargingPortId) {
        const port = await tx.chargingPoint.findUnique({
          where: { id: session.chargingPortId },
        });
        if (port && port.status !== 'ISOLATED' && port.status !== 'FAULTY') {
          await tx.chargingPoint.update({
            where: { id: port.id },
            data: { status: 'AVAILABLE', currentPowerKw: 0 },
          });
        }
      }
      const hub = await tx.mobilityHub.findUnique({
        where: { id: session.hubId },
      });
      if (hub) {
        await tx.mobilityHub.update({
          where: { id: hub.id },
          data: session.checkedIn
            ? { coreBaysOccupied: Math.max(0, hub.coreBaysOccupied - 1) }
            : {
                reservedInboundBays: Math.max(
                  0,
                  (hub.reservedInboundBays ?? 0) - 1,
                ),
              },
        });
      }
      const updated = await tx.parkingChargingSession.update({
        where: { id: session.id },
        data: {
          parkingStatus: 'EXITED',
          chargingStatus: 'CHARGING_COMPLETED',
          currentKw: 0,
        },
      });
      return toSessionDto(updated);
    });
  }
}

import {
  BadRequestException,
  ConflictException,
} from '@nestjs/common';

import type { IBarrierGatePort } from '../../infrastructure/adapters/hardware.ports';
import type { ParkingChargingRepository } from './parking-charging.repository';
import { ParkingChargingService } from './parking-charging.service';

describe('ParkingChargingService', () => {
  let mockTx: {
    parkingChargingSession: {
      findFirst: jest.Mock;
      create: jest.Mock;
      updateMany: jest.Mock;
      update: jest.Mock;
    };
    mobilityHub: {
      findUnique: jest.Mock;
      update: jest.Mock;
    };
  };
  let repo: jest.Mocked<ParkingChargingRepository>;
  let gatePort: jest.Mocked<IBarrierGatePort>;
  let service: ParkingChargingService;

  const baseDto = {
    hubId: 'hub-dorm-a',
    bayCode: 'A04',
    floor: 1,
    vehicleModel: 'VinFast Feliz S',
    plateNumber: '59-MD1 12345',
    arrivalDate: '12 Dec 2026',
    arrivalTime: '08:30 AM',
    durationHours: 2,
  };

  beforeEach(() => {
    mockTx = {
      parkingChargingSession: {
        findFirst: jest.fn(),
        create: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        update: jest.fn(),
      },
      mobilityHub: {
        findUnique: jest.fn(),
        update: jest.fn(),
      },
    };

    repo = {
      runTransaction: jest.fn((fn) => fn(mockTx as never)),
      listChargingPoints: jest.fn(),
      findLatestSessionByUser: jest.fn(),
      findActiveHoldByUser: jest.fn(),
      findHubById: jest.fn(),
      findChargingPointById: jest.fn(),
    } as unknown as jest.Mocked<ParkingChargingRepository>;

    gatePort = {
      openGate: jest.fn().mockResolvedValue(undefined),
      unlockSharedVehicle: jest.fn(),
    };

    service = new ParkingChargingService(repo, gatePort);
  });

  it('reserveBay increments reservedInboundBays (not coreBaysOccupied) and rejects when reservedInboundBays exhausts capacity', async () => {
    mockTx.parkingChargingSession.findFirst.mockResolvedValue(null);
    mockTx.mobilityHub.findUnique.mockResolvedValueOnce({
      id: 'hub-dorm-a',
      shortName: 'Dormitory Zone A',
      coreBaysTotal: 80,
      coreBaysOccupied: 78,
      bufferBaysTotal: 5,
      bufferBaysOccupied: 5,
      reservedInboundBays: 1,
    });
    mockTx.parkingChargingSession.create.mockImplementation(({ data }) =>
      Promise.resolve(data),
    );

    const created = await service.reserveBay('usr-sv-01', baseDto);
    expect(created.parkingStatus).toBe('RESERVED');
    expect(created.checkedIn).toBe(false);
    expect(mockTx.mobilityHub.update).toHaveBeenCalledWith({
      where: { id: 'hub-dorm-a' },
      data: { reservedInboundBays: 2 },
    });

    mockTx.mobilityHub.findUnique.mockResolvedValueOnce({
      id: 'hub-dorm-a',
      shortName: 'Dormitory Zone A',
      coreBaysTotal: 80,
      coreBaysOccupied: 78,
      bufferBaysTotal: 5,
      bufferBaysOccupied: 5,
      reservedInboundBays: 2,
    });

    await expect(service.reserveBay('usr-sv-02', baseDto)).rejects.toThrow(
      BadRequestException,
    );
  });

  it('reserveBay rejects booking a bay that is already reserved or occupied', async () => {
    mockTx.parkingChargingSession.findFirst
      .mockResolvedValueOnce(null) // no active user session
      .mockResolvedValueOnce({ id: 'pcs-existing', bayCode: 'BAY-A04' });

    await expect(service.reserveBay('usr-sv-02', baseDto)).rejects.toThrow(
      ConflictException,
    );
    expect(mockTx.parkingChargingSession.create).not.toHaveBeenCalled();
  });

  it('checkIn opens barrier gate and promotes commitment from reservedInboundBays to coreBaysOccupied', async () => {
    repo.findActiveHoldByUser.mockResolvedValue({
      id: 'pcs-1',
      reservationId: 'PRK-2026-101',
      userId: 'usr-sv-01',
      hubId: 'hub-dorm-a',
      bayCode: 'BAY-A04',
      floor: 1,
      vehicleModel: 'VinFast Feliz S',
      plateNumber: '59-MD1 12345',
      arrivalDate: '12 Dec 2026',
      arrivalTime: '08:30 AM',
      durationHours: 2,
      ePassCode: 'EPASS-VNU-A04',
      pinCode: '482-910',
      parkingStatus: 'RESERVED',
      checkedIn: false,
      chargingPortId: null,
      chargingPortCode: null,
      connectorType: 'TYPE_2',
      chargingStatus: 'PENDING',
      socPercent: 48,
      targetSocPercent: 90,
      currentKw: 0,
      energyDeliveredKwh: 0,
      chargingElapsedMins: 0,
      interruptionReason: null,
    } as never);
    mockTx.mobilityHub.findUnique.mockResolvedValue({
      id: 'hub-dorm-a',
      coreBaysTotal: 80,
      coreBaysOccupied: 69,
      bufferBaysTotal: 15,
      bufferBaysOccupied: 13,
      reservedInboundBays: 2,
    });

    const checked = await service.checkIn('usr-sv-01');

    expect(gatePort.openGate).toHaveBeenCalledWith(
      'hub-dorm-a',
      'EPASS-VNU-A04',
    );
    expect(checked.checkedIn).toBe(true);
    expect(checked.parkingStatus).toBe('CHECKED_IN');
    expect(mockTx.mobilityHub.update).toHaveBeenCalledWith({
      where: { id: 'hub-dorm-a' },
      data: {
        coreBaysOccupied: 70,
        bufferBaysOccupied: 13,
        reservedInboundBays: 1,
      },
    });
  });

  it('checkIn rejects reusing an e-Pass that was already checked in', async () => {
    repo.findActiveHoldByUser.mockResolvedValue({
      id: 'pcs-1',
      hubId: 'hub-dorm-a',
      ePassCode: 'EPASS-VNU-A04',
      parkingStatus: 'CHECKED_IN',
      checkedIn: true,
    } as never);

    await expect(service.checkIn('usr-sv-01')).rejects.toThrow(
      ConflictException,
    );
    expect(gatePort.openGate).not.toHaveBeenCalled();
  });
});

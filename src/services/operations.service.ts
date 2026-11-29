import type {
  ActiveParkingAndCharging,
  ChargingPoint,
  IncidentRecord,
  MobilityHub,
  RedistributionOrder,
  RedistributionStatus,
} from '@/types';

const TERMINAL_ORDER_STATUSES: RedistributionStatus[] = [
  'COMPLETED',
  'PARTIAL_COMPLETED',
  'CANCELLED',
];

export function isTerminalRedistributionStatus(
  status: RedistributionStatus,
): boolean {
  return TERMINAL_ORDER_STATUSES.includes(status);
}

export function getDispatchableVehicleCount(
  sourceHub: MobilityHub,
  orders: RedistributionOrder[],
) {
  const committed = orders
    .filter(
      (order) =>
        order.sourceHubId === sourceHub.id &&
        !isTerminalRedistributionStatus(order.status),
    )
    .reduce((total, order) => total + order.vehicleCount, 0);
  return Math.max(0, sourceHub.sharedEvsReady - committed);
}

export function applyRedistributionOrdersToHubs(
  baseHubs: MobilityHub[],
  orders: RedistributionOrder[],
  baselineOrderIds: string[] = ['ro-6767', 'ro-301'],
): MobilityHub[] {
  const inboundDeltaByHub: Record<string, number> = {};
  const readyDeltaByHub: Record<string, number> = {};

  for (const order of orders) {
    const isBaseline = baselineOrderIds.includes(order.id);
    const isTerminal = isTerminalRedistributionStatus(order.status);

    if (!isBaseline && !isTerminal) {
      inboundDeltaByHub[order.destinationHubId] =
        (inboundDeltaByHub[order.destinationHubId] ?? 0) +
        order.reservedDestinationBays;
    }

    if (isBaseline && isTerminal) {
      inboundDeltaByHub[order.destinationHubId] =
        (inboundDeltaByHub[order.destinationHubId] ?? 0) -
        order.reservedDestinationBays;
    }

    if (order.status === 'COMPLETED' || order.status === 'PARTIAL_COMPLETED') {
      const deliveredCount =
        order.status === 'PARTIAL_COMPLETED'
          ? Math.max(1, Math.ceil(order.vehicleCount / 2))
          : order.vehicleCount;

      readyDeltaByHub[order.destinationHubId] =
        (readyDeltaByHub[order.destinationHubId] ?? 0) + deliveredCount;
      readyDeltaByHub[order.sourceHubId] =
        (readyDeltaByHub[order.sourceHubId] ?? 0) - deliveredCount;
    }
  }

  return baseHubs.map((hub) => {
    const inboundDelta = inboundDeltaByHub[hub.id] ?? 0;
    const readyDelta = readyDeltaByHub[hub.id] ?? 0;
    if (inboundDelta === 0 && readyDelta === 0) return hub;
    return {
      ...hub,
      reservedInboundBays: Math.max(0, hub.reservedInboundBays + inboundDelta),
      sharedEvsReady: Math.max(0, hub.sharedEvsReady + readyDelta),
    };
  });
}

export function applyIncidentIsolation(params: {
  incidentId: string;
  assignedCrew?: string;
  dispatchNotes?: string;
  incidents: IncidentRecord[];
  chargingPoints: ChargingPoint[];
  activeParking: ActiveParkingAndCharging | null;
}) {
  const {
    incidentId,
    assignedCrew,
    dispatchNotes,
    incidents,
    chargingPoints,
    activeParking,
  } = params;
  const target = incidents.find((inc) => inc.id === incidentId);
  const cleanNotes = dispatchNotes?.trim();
  const isActivePortAffected =
    target &&
    activeParking &&
    activeParking.chargingPortId === target.resourceId;

  return {
    incidents: incidents.map((inc) =>
      inc.id === incidentId
        ? {
            ...inc,
            status: 'ISOLATED' as const,
            assignedCrew: assignedCrew ?? inc.assignedCrew,
            description: cleanNotes
              ? `${inc.description} [Dispatch Note: ${cleanNotes}]`
              : inc.description,
          }
        : inc,
    ),
    chargingPoints: target
      ? chargingPoints.map((cp) =>
          cp.id === target.resourceId
            ? { ...cp, status: 'ISOLATED' as const, currentPowerKw: 0 }
            : cp,
        )
      : chargingPoints,
    activeParking: isActivePortAffected
      ? {
          ...activeParking,
          chargingStatus: 'INTERRUPTED' as const,
          currentKw: 0,
          interruptionReason: `Remote safety isolation triggered for ${target.resourceCode}. Parking bay remains reserved.`,
        }
      : activeParking,
  };
}

export function buildRedistributionOrder(payload: {
  sourceHubId: string;
  destinationHubId: string;
  vehicleCount: number;
  assignedCrew: string;
}): RedistributionOrder {
  return {
    id: `ro-${Date.now()}`,
    code: `ORD-${Math.floor(6768 + Math.random() * 200)}`,
    sourceHubId: payload.sourceHubId,
    destinationHubId: payload.destinationHubId,
    vehicleCount: payload.vehicleCount,
    reservedDestinationBays: payload.vehicleCount,
    status: 'DISPATCHED',
    assignedCrew: payload.assignedCrew,
    createdAt: 'Just now',
  };
}

export function applyRedistributionHubTransfers(params: {
  order: RedistributionOrder | undefined;
  status: RedistributionOrder['status'];
  hubs: MobilityHub[];
}): MobilityHub[] {
  const { order, status, hubs } = params;
  if (!order) return hubs;

  if (
    isTerminalRedistributionStatus(order.status) ||
    !isTerminalRedistributionStatus(status)
  ) {
    return hubs;
  }

  const deliveredCount =
    status === 'PARTIAL_COMPLETED'
      ? Math.max(1, Math.ceil(order.vehicleCount / 2))
      : order.vehicleCount;

  return hubs.map((h) => {
    if (h.id === order.destinationHubId) {
      return {
        ...h,
        reservedInboundBays: Math.max(
          0,
          h.reservedInboundBays - order.reservedDestinationBays,
        ),
        sharedEvsReady:
          status === 'CANCELLED'
            ? h.sharedEvsReady
            : h.sharedEvsReady + deliveredCount,
      };
    }
    if (h.id === order.sourceHubId && status !== 'CANCELLED') {
      return {
        ...h,
        sharedEvsReady: Math.max(0, h.sharedEvsReady - deliveredCount),
      };
    }
    return h;
  });
}

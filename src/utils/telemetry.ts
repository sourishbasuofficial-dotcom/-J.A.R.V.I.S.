import type { TelemetryData } from '../types/jarvis';

export const INITIAL_SIMULATED_TELEMETRY: TelemetryData = {
  cpu: 24,
  ram: 52,
  battery: 88,
  disk: 61,
  isCharging: true,
};

export function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value * 10) / 10));
}

/**
 * Produces deterministic, organic simulated PC telemetry steps when the local bridge is offline.
 */
export function stepSimulatedTelemetry(prev: TelemetryData, tick: number): TelemetryData {
  const cpuWave = Math.sin(tick * 0.55) * 4.2 + Math.cos(tick * 1.13) * 2.4;
  const ramWave = Math.sin(tick * 0.27 + 1.2) * 1.4 + Math.cos(tick * 0.61) * 0.8;
  const batteryDrift = tick % 18 === 0 ? -0.2 : 0;
  const diskWave = Math.sin(tick * 0.12) * 0.15;

  const nextCpu = clampPercent(Math.max(8, Math.min(86, prev.cpu * 0.72 + (28 + cpuWave * 2.4) * 0.28)));
  const nextRam = clampPercent(Math.max(36, Math.min(78, prev.ram * 0.85 + (54 + ramWave * 2) * 0.15)));
  const nextBattery = clampPercent(prev.battery <= 18 ? 88 : prev.battery + batteryDrift);
  const nextDisk = clampPercent(Math.max(40, Math.min(92, prev.disk + diskWave)));

  return {
    cpu: Math.round(nextCpu),
    ram: Math.round(nextRam),
    battery: Math.round(nextBattery),
    disk: Math.round(nextDisk),
    isCharging: prev.isCharging ?? true,
  };
}

function readNumericField(obj: Record<string, unknown>, keys: string[]): number | null {
  for (const key of keys) {
    const raw = obj[key];
    if (typeof raw === 'number' && Number.isFinite(raw)) {
      return raw;
    }
    if (typeof raw === 'string' && raw.trim() !== '' && Number.isFinite(Number(raw))) {
      return Number(raw);
    }
  }
  return null;
}

/**
 * Safely normalizes telemetry payloads returned by `GET http://127.0.0.1:8000/telemetry`.
 */
export function normalizeBridgeTelemetry(raw: unknown): TelemetryData | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  const cpu = readNumericField(obj, ['cpu', 'cpu_percent', 'cpuUsage']);
  const ram = readNumericField(obj, ['ram', 'ram_percent', 'memory', 'memory_percent', 'mem']);
  const battery = readNumericField(obj, ['battery', 'battery_percent', 'batteryLevel']);
  const disk = readNumericField(obj, ['disk', 'disk_percent', 'diskUsage', 'storage']);

  if (cpu === null && ram === null && battery === null && disk === null) {
    return null;
  }

  return {
    cpu: Math.round(clampPercent(cpu ?? 0)),
    ram: Math.round(clampPercent(ram ?? 0)),
    battery: Math.round(clampPercent(battery ?? 100)),
    disk: Math.round(clampPercent(disk ?? 0)),
    isCharging: typeof obj.isCharging === 'boolean' ? obj.isCharging : typeof obj.plugged === 'boolean' ? obj.plugged : undefined,
    uptime: typeof obj.uptime === 'string' ? obj.uptime : undefined,
  };
}

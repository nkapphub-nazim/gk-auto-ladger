import type { VehicleEntry } from '../types/garage';

export interface GeneralCustomerVehicle {
  normalizedRegNo: string;
  registrationNumber: string;
  vehicleName: string;
  vehicleCompany: string;
  latestMeterReading: number;
  lastVisitDate: string;
  visitCount: number;
  totalBill: number;
  totalPaid: number;
  totalDue: number;
  entries: VehicleEntry[];
}

export interface GeneralCustomerAccount {
  id: string; // `${normName}::${phone10}`
  ownerName: string;
  contactNumber: string;
  phone10: string;
  alternateContactNumber: string;
  address: string;
  vehicles: GeneralCustomerVehicle[];
  entries: VehicleEntry[];
  vehicleCount: number;
  totalEntries: number;
  totalBill: number;
  totalPaid: number;
  totalDue: number;
  lastVisitDate: string;
}

export function normalizeCustomerNameKey(raw: string | undefined | null): string {
  return (raw || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

export function normalizePhone10(raw: string | undefined | null): string {
  const digits = (raw || '').replace(/\D/g, '');
  if (digits.length < 10) return '';
  return digits.slice(-10);
}

export function normalizeRegKey(raw: string | undefined | null): string {
  return (raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function compareEntriesNewestFirst(a: VehicleEntry, b: VehicleEntry): number {
  const dateCmp = (b.entryDate || '').localeCompare(a.entryDate || '');
  if (dateCmp !== 0) return dateCmp;
  const updCmp = (b.updatedAt || b.createdAt || '').localeCompare(a.updatedAt || a.createdAt || '');
  if (updCmp !== 0) return updCmp;
  return (b.billNumber || 0) - (a.billNumber || 0);
}

/**
 * Automatically builds General Customer accounts for customers who share
 * the same normalized Name + 10-digit Mobile Number and own 2 or more
 * distinct vehicles (unique normalized registration number).
 */
export function buildGeneralCustomerAccounts(entries: VehicleEntry[]): GeneralCustomerAccount[] {
  const grouped = new Map<string, { phone10: string; entries: VehicleEntry[] }>();

  for (const e of entries) {
    if (e.isDeleted) continue;
    if (e.customerType !== 'General') continue;

    const normName = normalizeCustomerNameKey(e.ownerName);
    const phone10 = normalizePhone10(e.contactNumber);
    if (!normName || !phone10) continue;

    const key = `${normName}::${phone10}`;
    const existing = grouped.get(key);
    if (existing) {
      existing.entries.push(e);
    } else {
      grouped.set(key, { phone10, entries: [e] });
    }
  }

  const accounts: GeneralCustomerAccount[] = [];

  grouped.forEach(({ phone10, entries: groupEntries }, id) => {
    const sortedEntries = [...groupEntries].sort(compareEntriesNewestFirst);
    const vehicleMap = new Map<string, VehicleEntry[]>();

    for (const e of sortedEntries) {
      const regKey = normalizeRegKey(e.registrationNumber);
      if (!regKey) continue;
      const list = vehicleMap.get(regKey);
      if (list) list.push(e);
      else vehicleMap.set(regKey, [e]);
    }

    // Include ONLY General customers with 2 or more unique vehicles
    if (vehicleMap.size < 2) return;

    const vehicles: GeneralCustomerVehicle[] = [];
    vehicleMap.forEach((vEntries, normalizedRegNo) => {
      const sortedV = [...vEntries].sort(compareEntriesNewestFirst);
      const latest = sortedV[0];
      let latestMeterReading = 0;
      let totalBill = 0;
      let totalPaid = 0;
      let totalDue = 0;
      for (const ve of sortedV) {
        if ((ve.meterReading || 0) > latestMeterReading) {
          latestMeterReading = ve.meterReading || 0;
        }
        totalBill += Number(ve.billAmount) || 0;
        totalPaid += Number(ve.totalPaid) || 0;
        totalDue += Number(ve.dueAmount) || 0;
      }

      vehicles.push({
        normalizedRegNo,
        registrationNumber: latest.registrationNumber,
        vehicleName: latest.vehicleName || '',
        vehicleCompany: latest.vehicleCompany || '',
        latestMeterReading,
        lastVisitDate: latest.entryDate || '',
        visitCount: sortedV.length,
        totalBill,
        totalPaid,
        totalDue,
        entries: sortedV,
      });
    });

    vehicles.sort((a, b) => b.lastVisitDate.localeCompare(a.lastVisitDate));

    const latestEntry = sortedEntries[0];
    const addressEntry = sortedEntries.find((e) => (e.address || '').trim());
    const altPhoneEntry = sortedEntries.find((e) => (e.alternateContactNumber || '').trim());

    let totalBill = 0;
    let totalPaid = 0;
    let totalDue = 0;
    for (const e of sortedEntries) {
      totalBill += Number(e.billAmount) || 0;
      totalPaid += Number(e.totalPaid) || 0;
      totalDue += Number(e.dueAmount) || 0;
    }

    accounts.push({
      id,
      ownerName: latestEntry.ownerName.trim(),
      contactNumber: latestEntry.contactNumber.trim(),
      phone10,
      alternateContactNumber: altPhoneEntry?.alternateContactNumber?.trim() || '',
      address: addressEntry?.address?.trim() || '',
      vehicles,
      entries: sortedEntries,
      vehicleCount: vehicles.length,
      totalEntries: sortedEntries.length,
      totalBill,
      totalPaid,
      totalDue,
      lastVisitDate: latestEntry.entryDate || '',
    });
  });

  accounts.sort((a, b) => {
    if (b.totalDue !== a.totalDue) return b.totalDue - a.totalDue;
    const dateCmp = (b.lastVisitDate || '').localeCompare(a.lastVisitDate || '');
    if (dateCmp !== 0) return dateCmp;
    return a.ownerName.localeCompare(b.ownerName);
  });

  return accounts;
}

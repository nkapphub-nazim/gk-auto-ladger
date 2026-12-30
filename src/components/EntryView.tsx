import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  Camera,
  Check,
  History,
  ImagePlus,
  Pencil,
  Plus,
  RotateCcw,
  ScanBarcode,
  Trash2,
  Upload,
  Wallet,
  X,
} from 'lucide-react';
import {
  loadSavedSortKey,
  saveSortKey,
  sortEntries,
  type EntrySortKey,
} from '../lib/entrySort';
import { EntrySortSelect } from './EntrySortSelect';
import type {
  AdvancePayment,
  AppAccount,
  AvgInputUnit,
  BillType,
  CarBazarAccount,
  CustomerType,
  EntryVehiclePrefill,
  GarageProfile,
  GstMode,
  Language,
  LineItem,
  PartCategory,
  PaymentMode,
  PhotoAttachment,
  ReminderVisitPurpose,
  ServiceReminder,
  SparePartItem,
  StaffMember,
  VehicleEntry,
  VehicleStatus,
} from '../types/garage';
import { formatDateDisplay, formatINR, getStrings, paymentModeLabels, statusLabels, todayISO } from '../lib/i18n';
import {
  calculateBillTotals,
  compressImage,
  createVehicleEntry,
  genId,
  sumAdvancePayments,
  updateVehicleEntry,
  upsertServiceReminder,
} from '../lib/garageStore';
import { formatFirestoreErrorMessage } from '../lib/firebase';
import {
  DEFAULT_ALERT_DAYS_BEFORE,
  DEFAULT_INTERVAL_KM,
  DEFAULT_INTERVAL_MONTHS,
  calculateEffectiveAvgKmPerDay,
  computeReminderSchedule,
  normalizeRegNo,
} from '../lib/serviceReminder';
import { getGarageDriveFolders, uploadBlobToDrive } from '../lib/driveService';
import { getDriveAccessToken } from '../lib/firebase';
import { BarcodeScannerModal } from './BarcodeScannerModal';
import { ConfirmModal } from './ConfirmModal';
import {
  FormLegend,
  OptionalTag,
  RequiredMark,
  last10Digits,
  scrollToFormField,
  stripOptionalSuffix,
} from './FormFieldHelpers';
import { PhoneNumberInput } from './PhoneNumberInput';
import {
  DEFAULT_PHONE_COUNTRY_CODE,
  parseStoredPhone,
  validateStoredPhone,
} from '../lib/phoneCountries';
import { MechanicStaffPicker } from './MechanicStaffPicker';

interface EntryViewProps {
  lang: Language;
  uid: string;
  userEmail: string;
  profile: GarageProfile;
  selectedYear: number | 'all';
  entries: VehicleEntry[];
  carBazars: CarBazarAccount[];
  partsCatalog: SparePartItem[];
  serviceReminders?: ServiceReminder[];
  staffMembers?: StaffMember[];
  garageMembers?: AppAccount[];
  openFormInitially?: boolean;
  editTarget?: VehicleEntry | null;
  prefillCustomer?: EntryVehiclePrefill | null;
  onClearPrefill?: () => void;
  canCreate?: boolean;
  canEdit?: boolean;
  hideFinancials?: boolean;
  onRequestAdminUnlock?: () => void;
  onEntryCreated?: () => void;
  onClearEditTarget: () => void;
  onSelectEntry: (entry: VehicleEntry) => void;
  onDirtyChange?: (dirty: boolean) => void;
  saveActionRef?: React.MutableRefObject<(() => Promise<boolean>) | null>;
  onRequestCloseForm?: (closeFn: () => void) => void;
  onToast: (msg: string) => void;
  hasMoreEntries?: boolean;
  loadingMoreEntries?: boolean;
  onLoadMoreEntries?: () => void;
}

export const EntryView: React.FC<EntryViewProps> = ({
  lang,
  uid,
  userEmail,
  profile,
  selectedYear,
  entries,
  carBazars,
  partsCatalog,
  serviceReminders = [],
  staffMembers = [],
  garageMembers = [],
  openFormInitially = false,
  editTarget,
  prefillCustomer,
  onClearPrefill,
  canCreate = true,
  canEdit = true,
  hideFinancials = false,
  onRequestAdminUnlock,
  onEntryCreated,
  onClearEditTarget,
  onSelectEntry,
  onDirtyChange,
  saveActionRef,
  onRequestCloseForm,
  onToast,
  hasMoreEntries = false,
  loadingMoreEntries = false,
  onLoadMoreEntries,
}) => {
  const t = getStrings(lang);
  const [showForm, setShowForm] = useState(openFormInitially);
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [typeFilter, setTypeFilter] = useState<string>('ALL');
  const [sortKey, setSortKey] = useState<EntrySortKey>(() =>
    loadSavedSortKey('entry_list', 'date_desc')
  );
  const [scannerOpen, setScannerOpen] = useState(false);

  // Form states
  const [entryDate, setEntryDate] = useState(todayISO());
  const [billNumber, setBillNumber] = useState(String(profile.nextBillNumber || 1));
  const [registrationNumber, setRegistrationNumber] = useState('');
  const [vehicleName, setVehicleName] = useState('');
  const [vehicleCompany, setVehicleCompany] = useState('');
  const [workDetails, setWorkDetails] = useState('');
  const [customerType, setCustomerType] = useState<CustomerType>('General');
  const [carBazarId, setCarBazarId] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [contactNumber, setContactNumber] = useState('');
  const [contactCountryCode, setContactCountryCode] = useState(DEFAULT_PHONE_COUNTRY_CODE);
  const [alternateContactNumber, setAlternateContactNumber] = useState('');
  const [altContactCountryCode, setAltContactCountryCode] = useState(DEFAULT_PHONE_COUNTRY_CODE);
  const [address, setAddress] = useState('');
  const [meterReading, setMeterReading] = useState('');
  const [billType, setBillType] = useState<BillType>('Normal');
  const [customerGstin, setCustomerGstin] = useState('');
  const [hsnSac, setHsnSac] = useState('998729');
  const [gstMode, setGstMode] = useState<GstMode>('CGST_SGST');
  const [gstRate, setGstRate] = useState(String(profile.defaultGstRate ?? 18));
  const [partsTotalManual, setPartsTotalManual] = useState('');
  const [labourTotalManual, setLabourTotalManual] = useState('');
  const [otherCharges, setOtherCharges] = useState('');
  const [discount, setDiscount] = useState('');
  const [jamaAmount, setJamaAmount] = useState('');
  const [jamaDate, setJamaDate] = useState(todayISO());
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('Cash');
  const [paymentRef, setPaymentRef] = useState('');
  const [advancePayments, setAdvancePayments] = useState<AdvancePayment[]>([]);
  const [advanceModalOpen, setAdvanceModalOpen] = useState(false);
  const [editingAdvanceId, setEditingAdvanceId] = useState<string | null>(null);
  const [advDate, setAdvDate] = useState(todayISO());
  const [advAmount, setAdvAmount] = useState('');
  const [advMode, setAdvMode] = useState<PaymentMode>('Cash');
  const [advRef, setAdvRef] = useState('');
  const [advNotes, setAdvNotes] = useState('');
  const [advError, setAdvError] = useState('');
  const [deleteAdvanceTarget, setDeleteAdvanceTarget] = useState<AdvancePayment | null>(null);
  const [photoMenuKind, setPhotoMenuKind] = useState<'vehicle' | 'bill' | null>(null);
  const [mechanicName, setMechanicName] = useState('');
  const [status, setStatus] = useState<VehicleStatus>('In Repair');
  const [deliveryDate, setDeliveryDate] = useState('');
  const [remarks, setRemarks] = useState('');
  const [lineItems, setLineItems] = useState<LineItem[]>([]);
  const [photos, setPhotos] = useState<PhotoAttachment[]>([]);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formTouched, setFormTouched] = useState(false);

  // Smart Autofill state (New Entry only; never overwrites meterReading, workDetails, or user-typed values)
  const [autofillSource, setAutofillSource] = useState<VehicleEntry | null>(null);
  const [autofillTrigger, setAutofillTrigger] = useState<'reg' | 'phone' | null>(null);
  const [autofillMatches, setAutofillMatches] = useState<VehicleEntry[]>([]);
  const [autofillDismissedKey, setAutofillDismissedKey] = useState('');
  const appliedAutofillRegRef = useRef<string>('');
  const appliedAutofillPhoneRef = useRef<string>('');
  const preAutofillSnapshotRef = useRef<{
    customerType: CustomerType;
    carBazarId: string;
    registrationNumber: string;
    vehicleName: string;
    vehicleCompany: string;
    ownerName: string;
    contactNumber: string;
    alternateContactNumber: string;
    address: string;
  } | null>(null);
  const autofillChangedFieldsRef = useRef<Set<string>>(new Set());

  // Service Reminder section state
  const [srEnabled, setSrEnabled] = useState(false);
  const [srPurpose, setSrPurpose] = useState<ReminderVisitPurpose>('full_service');
  const [srAvgUnit, setSrAvgUnit] = useState<AvgInputUnit>('month');
  const [srAvgValue, setSrAvgValue] = useState('');
  const [srIntervalKm, setSrIntervalKm] = useState(String(DEFAULT_INTERVAL_KM));
  const [srIntervalMonths, setSrIntervalMonths] = useState(String(DEFAULT_INTERVAL_MONTHS));
  const [srAlertDays, setSrAlertDays] = useState(String(DEFAULT_ALERT_DAYS_BEFORE));
  const [srLastDate, setSrLastDate] = useState('');
  const [srLastKm, setSrLastKm] = useState('');
  const [srNotes, setSrNotes] = useState('');
  const [srMeterResetConfirmed, setSrMeterResetConfirmed] = useState(false);
  const srAutoSuggestedRegRef = useRef<string>('');

  const clearFieldError = (field: string) => {
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  const vehicleCamRef = useRef<HTMLInputElement>(null);
  const vehicleGalRef = useRef<HTMLInputElement>(null);
  const billCamRef = useRef<HTMLInputElement>(null);
  const billGalRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    onDirtyChange?.(showForm && formTouched);
  }, [showForm, formTouched, onDirtyChange]);

  useEffect(() => {
    return () => {
      onDirtyChange?.(false);
    };
  }, [onDirtyChange]);

  const resetForm = () => {
    setEntryDate(todayISO());
    setBillNumber(String(profile.nextBillNumber || 1));
    setRegistrationNumber('');
    setVehicleName('');
    setVehicleCompany('');
    setWorkDetails('');
    setCustomerType('General');
    setCarBazarId('');
    setOwnerName('');
    setContactNumber('');
    setContactCountryCode(DEFAULT_PHONE_COUNTRY_CODE);
    setAlternateContactNumber('');
    setAltContactCountryCode(DEFAULT_PHONE_COUNTRY_CODE);
    setAddress('');
    setMeterReading('');
    setBillType('Normal');
    setCustomerGstin('');
    setHsnSac('998729');
    setGstMode('CGST_SGST');
    setGstRate(String(profile.defaultGstRate ?? 18));
    setPartsTotalManual('');
    setLabourTotalManual('');
    setOtherCharges('');
    setDiscount('');
    setJamaAmount('');
    setJamaDate(todayISO());
    setPaymentMode('Cash');
    setPaymentRef('');
    setAdvancePayments([]);
    setAdvanceModalOpen(false);
    setEditingAdvanceId(null);
    setAdvDate(todayISO());
    setAdvAmount('');
    setAdvMode('Cash');
    setAdvRef('');
    setAdvNotes('');
    setAdvError('');
    setDeleteAdvanceTarget(null);
    setPhotoMenuKind(null);
    setMechanicName('');
    setStatus('In Repair');
    setDeliveryDate('');
    setRemarks('');
    setLineItems([]);
    setPhotos([]);
    setFormError('');
    setFieldErrors({});
    setFormTouched(false);
    setAutofillSource(null);
    setAutofillTrigger(null);
    setAutofillMatches([]);
    setAutofillDismissedKey('');
    appliedAutofillRegRef.current = '';
    appliedAutofillPhoneRef.current = '';
    preAutofillSnapshotRef.current = null;
    autofillChangedFieldsRef.current.clear();
    setSrEnabled(false);
    setSrPurpose('full_service');
    setSrAvgUnit('month');
    setSrAvgValue('');
    setSrIntervalKm(String(DEFAULT_INTERVAL_KM));
    setSrIntervalMonths(String(DEFAULT_INTERVAL_MONTHS));
    setSrAlertDays(String(DEFAULT_ALERT_DAYS_BEFORE));
    setSrLastDate('');
    setSrLastKm('');
    setSrNotes('');
    setSrMeterResetConfirmed(false);
    srAutoSuggestedRegRef.current = '';
  };

  useEffect(() => {
    if (openFormInitially) {
      resetForm();
      setShowForm(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openFormInitially]);

  useEffect(() => {
    if (prefillCustomer) {
      resetForm();
      setCustomerType(prefillCustomer.customerType);
      if (prefillCustomer.carBazarId) setCarBazarId(prefillCustomer.carBazarId);
      if (prefillCustomer.ownerName) setOwnerName(prefillCustomer.ownerName);
      if (prefillCustomer.contactNumber) {
        setContactNumber(prefillCustomer.contactNumber);
        setContactCountryCode(parseStoredPhone(prefillCustomer.contactNumber).country.code);
      }
      if (prefillCustomer.alternateContactNumber) {
        setAlternateContactNumber(prefillCustomer.alternateContactNumber);
        setAltContactCountryCode(parseStoredPhone(prefillCustomer.alternateContactNumber).country.code);
      }
      if (prefillCustomer.address) setAddress(prefillCustomer.address);
      if (prefillCustomer.registrationNumber) setRegistrationNumber(prefillCustomer.registrationNumber);
      if (prefillCustomer.vehicleName) setVehicleName(prefillCustomer.vehicleName);
      if (prefillCustomer.vehicleCompany) setVehicleCompany(prefillCustomer.vehicleCompany);
      if (prefillCustomer.meterReading) setMeterReading(String(prefillCustomer.meterReading));
      setShowForm(true);
      onClearPrefill?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefillCustomer]);

  useEffect(() => {
    if (editTarget) {
      setEntryDate(editTarget.entryDate);
      setBillNumber(String(editTarget.billNumber));
      setRegistrationNumber(editTarget.registrationNumber);
      setVehicleName(editTarget.vehicleName);
      setVehicleCompany(editTarget.vehicleCompany);
      setWorkDetails(editTarget.workDetails);
      setCustomerType(editTarget.customerType);
      setCarBazarId(editTarget.carBazarId);
      setOwnerName(editTarget.ownerName);
      setContactNumber(editTarget.contactNumber);
      setContactCountryCode(parseStoredPhone(editTarget.contactNumber).country.code);
      setAlternateContactNumber(editTarget.alternateContactNumber || '');
      setAltContactCountryCode(parseStoredPhone(editTarget.alternateContactNumber || '').country.code);
      setAddress(editTarget.address);
      setMeterReading(editTarget.meterReading ? String(editTarget.meterReading) : '');
      setBillType(editTarget.billType === 'GST' ? 'GST' : 'Normal');
      setCustomerGstin(editTarget.customerGstin || '');
      setHsnSac(editTarget.hsnSac || '998729');
      setGstMode(editTarget.gstMode === 'IGST' ? 'IGST' : 'CGST_SGST');
      setGstRate(String(editTarget.gstRate ?? profile.defaultGstRate ?? 18));
      setPartsTotalManual(editTarget.partsTotal ? String(editTarget.partsTotal) : '');
      setLabourTotalManual(editTarget.labourTotal ? String(editTarget.labourTotal) : '');
      setOtherCharges(editTarget.otherCharges ? String(editTarget.otherCharges) : '');
      setDiscount(editTarget.discount ? String(editTarget.discount) : '');
      const loadedAdvances = Array.isArray(editTarget.advancePayments) ? editTarget.advancePayments : [];
      setAdvancePayments(loadedAdvances);
      const advSum = sumAdvancePayments(loadedAdvances);
      const prevFinalPaid =
        editTarget.finalPaidAmount !== undefined
          ? Math.max(0, Number(editTarget.finalPaidAmount) || 0)
          : Math.max(0, (Number(editTarget.totalPaid) || 0) - advSum);
      setJamaAmount(prevFinalPaid > 0 ? String(prevFinalPaid) : '');
      setJamaDate(todayISO());
      setPaymentMode(editTarget.paymentMode || 'Cash');
      setPaymentRef('');
      setMechanicName(editTarget.mechanicName || '');
      const loadedDeliveryDate = (editTarget.deliveryDate || '').trim();
      setDeliveryDate(loadedDeliveryDate);
      setStatus(loadedDeliveryDate ? 'Delivered' : editTarget.status);
      setRemarks(editTarget.remarks || '');
      setLineItems(editTarget.lineItems || []);
      setPhotos(editTarget.photos || []);
      setFormError('');
      setFieldErrors({});
      setAutofillSource(null);
      setAutofillMatches([]);
      setAutofillDismissedKey('');
      appliedAutofillRegRef.current = '';
      appliedAutofillPhoneRef.current = '';
      setFormTouched(false);
      setShowForm(true);
    }
  }, [editTarget, profile.defaultGstRate]);

  const activeCarBazars = useMemo(() => carBazars.filter((cb) => !cb.isDeleted), [carBazars]);

  // Smart Autofill: non-deleted entries sorted newest first
  const sortedActiveEntries = useMemo(
    () =>
      entries
        .filter((e) => !e.isDeleted)
        .slice()
        .sort((a, b) => b.entryDate.localeCompare(a.entryDate) || b.billNumber - a.billNumber),
    [entries]
  );

  const applyAutofillFromEntry = (src: VehicleEntry, trigger: 'reg' | 'phone', forcePick = false) => {
    const srcNormReg = normalizeRegNo(src.registrationNumber);
    const srcPhone10 = last10Digits(src.contactNumber);

    // Capture what the user had typed BEFORE autofill modifies anything
    if (!preAutofillSnapshotRef.current) {
      preAutofillSnapshotRef.current = {
        customerType,
        carBazarId,
        registrationNumber,
        vehicleName,
        vehicleCompany,
        ownerName,
        contactNumber,
        alternateContactNumber,
        address,
      };
      autofillChangedFieldsRef.current = new Set();
    }
    const changed = autofillChangedFieldsRef.current;

    const nextType: CustomerType = src.customerType === 'CarBazar' ? 'CarBazar' : 'General';
    if (customerType !== nextType && (!carBazarId && !registrationNumber.trim() || forcePick || trigger === 'reg')) {
      if (trigger === 'reg' || forcePick || customerType === 'General') {
        if (customerType !== nextType) changed.add('customerType');
        setCustomerType(nextType);
      }
    }
    if (nextType === 'CarBazar' && src.carBazarId && !carBazarId) {
      const stillActive = activeCarBazars.some((cb) => cb.id === src.carBazarId);
      if (stillActive) {
        changed.add('carBazarId');
        setCarBazarId(src.carBazarId);
      }
    }

    // Never overwrite fields the user already typed — only fill blank fields (or explicit picker selection)
    if (trigger === 'phone' && src.registrationNumber && (!registrationNumber.trim() || forcePick)) {
      if (!registrationNumber.trim()) changed.add('registrationNumber');
      setRegistrationNumber(src.registrationNumber.toUpperCase());
    }
    if (src.vehicleName && (!vehicleName.trim() || forcePick)) {
      if (!vehicleName.trim()) changed.add('vehicleName');
      setVehicleName(src.vehicleName);
    }
    if (src.vehicleCompany && (!vehicleCompany.trim() || forcePick)) {
      if (!vehicleCompany.trim()) changed.add('vehicleCompany');
      setVehicleCompany(src.vehicleCompany);
    }
    if (src.ownerName && (!ownerName.trim() || forcePick)) {
      if (!ownerName.trim()) changed.add('ownerName');
      setOwnerName(src.ownerName);
    }
    if (trigger === 'reg' && src.contactNumber && !contactNumber.trim()) {
      changed.add('contactNumber');
      setContactNumber(src.contactNumber);
      setContactCountryCode(parseStoredPhone(src.contactNumber).country.code);
    }
    if (src.alternateContactNumber && !alternateContactNumber.trim()) {
      changed.add('alternateContactNumber');
      setAlternateContactNumber(src.alternateContactNumber);
      setAltContactCountryCode(parseStoredPhone(src.alternateContactNumber).country.code);
    }
    if (src.address && !address.trim()) {
      changed.add('address');
      setAddress(src.address);
    }
    // Intentionally do NOT overwrite meterReading or workDetails (new visit data)

    const srcPhoneKey =
      parseStoredPhone(src.contactNumber).country.code !== 'IN'
        ? (src.contactNumber || '').replace(/\D/g, '')
        : srcPhone10;
    if (srcNormReg && trigger === 'reg') appliedAutofillRegRef.current = srcNormReg;
    if (srcPhoneKey && trigger === 'phone') appliedAutofillPhoneRef.current = srcPhoneKey;
    if (forcePick) {
      if (srcNormReg) appliedAutofillRegRef.current = srcNormReg;
      if (srcPhoneKey) appliedAutofillPhoneRef.current = srcPhoneKey;
    }
    setAutofillSource(src);
    setAutofillTrigger(trigger);
    setAutofillMatches([]);
    setAutofillDismissedKey('');
    setFieldErrors((prev) => {
      const next = { ...prev };
      delete next.registrationNumber;
      delete next.vehicleName;
      delete next.ownerName;
      delete next.carBazarId;
      return next;
    });
  };

  const handleConfirmAutofill = () => {
    setAutofillSource(null);
    setAutofillTrigger(null);
    preAutofillSnapshotRef.current = null;
    autofillChangedFieldsRef.current = new Set();
  };

  const handleClearAutofill = () => {
    const norm = normalizeRegNo(registrationNumber);
    const ph10 = last10Digits(contactNumber);
    const dismissKey =
      autofillTrigger === 'phone' && ph10.length === 10
        ? `phone:${ph10}`
        : norm.length >= 4
        ? `reg:${norm}`
        : ph10.length === 10
        ? `phone:${ph10}`
        : '';
    setAutofillDismissedKey(dismissKey);
    if (autofillTrigger === 'reg') appliedAutofillRegRef.current = '';
    if (autofillTrigger === 'phone') appliedAutofillPhoneRef.current = '';

    // Restore ONLY the fields that autofill actually changed — NEVER erase what the user typed!
    const snap = preAutofillSnapshotRef.current;
    const changed = autofillChangedFieldsRef.current;
    if (snap && changed.size > 0) {
      if (changed.has('customerType')) setCustomerType(snap.customerType);
      if (changed.has('carBazarId')) setCarBazarId(snap.carBazarId);
      if (changed.has('registrationNumber')) setRegistrationNumber(snap.registrationNumber);
      if (changed.has('vehicleName')) setVehicleName(snap.vehicleName);
      if (changed.has('vehicleCompany')) setVehicleCompany(snap.vehicleCompany);
      if (changed.has('ownerName')) setOwnerName(snap.ownerName);
      if (changed.has('contactNumber')) {
        setContactNumber(snap.contactNumber);
        setContactCountryCode(parseStoredPhone(snap.contactNumber).country.code);
      }
      if (changed.has('alternateContactNumber')) {
        setAlternateContactNumber(snap.alternateContactNumber);
        setAltContactCountryCode(parseStoredPhone(snap.alternateContactNumber).country.code);
      }
      if (changed.has('address')) setAddress(snap.address);
    }

    preAutofillSnapshotRef.current = null;
    autofillChangedFieldsRef.current = new Set();
    setAutofillSource(null);
    setAutofillTrigger(null);
    setAutofillMatches([]);
  };

  // Watch Registration Number for exact normalized match (New Entry only)
  useEffect(() => {
    if (!showForm || editTarget) return;
    const norm = normalizeRegNo(registrationNumber);
    if (norm.length < 4) {
      if (appliedAutofillRegRef.current && autofillSource && last10Digits(contactNumber).length < 10) {
        appliedAutofillRegRef.current = '';
      }
      return;
    }
    if (autofillDismissedKey === `reg:${norm}`) return;
    if (appliedAutofillRegRef.current === norm) return;

    const match = sortedActiveEntries.find((e) => normalizeRegNo(e.registrationNumber) === norm);
    if (match) {
      applyAutofillFromEntry(match, 'reg');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showForm, editTarget, registrationNumber, sortedActiveEntries, autofillDismissedKey]);

  // Watch Contact Number for single match or multi-vehicle picker (New Entry only)
  useEffect(() => {
    if (!showForm || editTarget) return;
    if (contactCountryCode !== 'IN') {
      const fullDigits = (contactNumber || '').replace(/\D/g, '');
      const parsed = parseStoredPhone(contactNumber, contactCountryCode);
      if (parsed.digits.length < parsed.country.minLength) {
        if (autofillMatches.length > 0) setAutofillMatches([]);
        return;
      }
      if (autofillDismissedKey === `phone:${fullDigits}`) return;
      if (appliedAutofillPhoneRef.current === fullDigits) return;
      const matchesIntl = sortedActiveEntries.filter(
        (e) =>
          (e.contactNumber || '').replace(/\D/g, '') === fullDigits ||
          (e.alternateContactNumber || '').replace(/\D/g, '') === fullDigits
      );
      if (matchesIntl.length === 0) {
        if (autofillMatches.length > 0) setAutofillMatches([]);
        return;
      }
      const seenIntl = new Set<string>();
      const uniqueIntl: VehicleEntry[] = [];
      for (const ent of matchesIntl) {
        const key = normalizeRegNo(ent.registrationNumber) || ent.id;
        if (seenIntl.has(key)) continue;
        seenIntl.add(key);
        uniqueIntl.push(ent);
      }
      if (uniqueIntl.length === 1) {
        applyAutofillFromEntry(uniqueIntl[0], 'phone');
      } else if (uniqueIntl.length >= 2) {
        const currentNorm = normalizeRegNo(registrationNumber);
        const alreadyPicked =
          currentNorm.length >= 4 &&
          uniqueIntl.some((v) => normalizeRegNo(v.registrationNumber) === currentNorm);
        if (!alreadyPicked) setAutofillMatches(uniqueIntl);
      }
      return;
    }

    const ph10 = last10Digits(contactNumber);
    if (ph10.length !== 10) {
      if (autofillMatches.length > 0) setAutofillMatches([]);
      return;
    }
    if (autofillDismissedKey === `phone:${ph10}`) return;
    if (appliedAutofillPhoneRef.current === ph10) return;

    const matchingEntries = sortedActiveEntries.filter(
      (e) =>
        parseStoredPhone(e.contactNumber).country.code === 'IN' && last10Digits(e.contactNumber) === ph10 ||
        parseStoredPhone(e.alternateContactNumber).country.code === 'IN' && last10Digits(e.alternateContactNumber) === ph10
    );
    if (matchingEntries.length === 0) {
      if (autofillMatches.length > 0) setAutofillMatches([]);
      return;
    }

    // Dedupe by normalized registration number (keep newest entry per vehicle)
    const seen = new Set<string>();
    const uniqueVehicles: VehicleEntry[] = [];
    for (const ent of matchingEntries) {
      const key = normalizeRegNo(ent.registrationNumber) || ent.id;
      if (seen.has(key)) continue;
      seen.add(key);
      uniqueVehicles.push(ent);
    }

    if (uniqueVehicles.length === 1) {
      applyAutofillFromEntry(uniqueVehicles[0], 'phone');
    } else if (uniqueVehicles.length >= 2) {
      // If current reg number already matches one of them, don't nag with picker
      const currentNorm = normalizeRegNo(registrationNumber);
      const alreadyPicked =
        currentNorm.length >= 4 &&
        uniqueVehicles.some((v) => normalizeRegNo(v.registrationNumber) === currentNorm);
      if (!alreadyPicked) {
        setAutofillMatches(uniqueVehicles);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showForm, editTarget, contactNumber, contactCountryCode, sortedActiveEntries, autofillDismissedKey]);

  // Existing Service Reminder auto-detection by normalized registration number
  const normalizedReg = useMemo(() => normalizeRegNo(registrationNumber), [registrationNumber]);
  const existingReminder = useMemo(
    () => (normalizedReg ? serviceReminders.find((r) => r.normalizedRegNo === normalizedReg) || null : null),
    [normalizedReg, serviceReminders]
  );

  useEffect(() => {
    if (!showForm || !existingReminder || srAutoSuggestedRegRef.current === existingReminder.normalizedRegNo) return;
    srAutoSuggestedRegRef.current = existingReminder.normalizedRegNo;
    setSrAvgUnit(existingReminder.avgInputUnit);
    setSrAvgValue(existingReminder.avgInputValue > 0 ? String(existingReminder.avgInputValue) : '');
    setSrIntervalKm(String(existingReminder.intervalKm || DEFAULT_INTERVAL_KM));
    setSrIntervalMonths(String(existingReminder.intervalMonths || DEFAULT_INTERVAL_MONTHS));
    setSrAlertDays(String(existingReminder.alertDaysBefore || DEFAULT_ALERT_DAYS_BEFORE));
    setSrLastDate(existingReminder.lastServiceDate);
    setSrLastKm(String(existingReminder.lastServiceKm));
    setSrNotes(existingReminder.serviceNotes || '');
    setSrMeterResetConfirmed(false);
    // For active/snoozed existing reminders, default purpose to Other Work (update meter only)
    if (existingReminder.status === 'active' || existingReminder.status === 'snoozed') {
      setSrPurpose('other_work');
    }
  }, [showForm, existingReminder]);

  const meterNum = Math.max(0, Math.round(Number(meterReading) || 0));
  const meterAnomaly =
    !!existingReminder && meterNum > 0 && meterNum < existingReminder.latestOdometerKm;

  const reminderPreview = useMemo(() => {
    if (!srEnabled) return null;
    const isFull = srPurpose === 'full_service' || !existingReminder;
    const baseLastDate = isFull
      ? srLastDate || entryDate || todayISO()
      : existingReminder?.lastServiceDate || entryDate || todayISO();
    const baseLastKm = isFull
      ? srLastKm !== ''
        ? Math.max(0, Math.round(Number(srLastKm) || 0))
        : meterNum
      : existingReminder?.lastServiceKm || 0;
    const effectiveLatestKm = isFull
      ? baseLastKm
      : meterNum > 0 && (!meterAnomaly || srMeterResetConfirmed)
      ? meterNum
      : existingReminder?.latestOdometerKm || baseLastKm;
    const effectiveLatestDate = isFull
      ? baseLastDate
      : meterNum > 0 && (!meterAnomaly || srMeterResetConfirmed)
      ? entryDate || todayISO()
      : existingReminder?.latestOdometerDate || baseLastDate;

    const avgRes = calculateEffectiveAvgKmPerDay({
      avgInputValue: Number(srAvgValue) || 0,
      avgInputUnit: srAvgUnit,
      lastServiceDate: baseLastDate,
      lastServiceKm: baseLastKm,
      latestOdometerDate: effectiveLatestDate,
      latestOdometerKm: effectiveLatestKm,
      isNonServiceVisit: !isFull,
    });

    const schedule = computeReminderSchedule({
      lastServiceDate: baseLastDate,
      lastServiceKm: baseLastKm,
      latestOdometerKm: effectiveLatestKm,
      latestOdometerDate: effectiveLatestDate,
      intervalKm: Math.max(100, Math.round(Number(srIntervalKm) || DEFAULT_INTERVAL_KM)),
      intervalMonths: Math.max(1, Math.round(Number(srIntervalMonths) || DEFAULT_INTERVAL_MONTHS)),
      alertDaysBefore: Math.max(1, Math.min(90, Math.round(Number(srAlertDays) || DEFAULT_ALERT_DAYS_BEFORE))),
      avgKmPerDayEffective: avgRes.avgKmPerDayEffective,
      status: isFull ? 'active' : existingReminder?.status === 'snoozed' ? 'snoozed' : 'active',
      snoozedUntilDate: !isFull && existingReminder?.status === 'snoozed' ? existingReminder.snoozedUntilDate : '',
    });

    return {
      isFull,
      baseLastDate,
      baseLastKm,
      effectiveLatestKm,
      effectiveLatestDate,
      avgRes,
      schedule,
    };
  }, [
    srEnabled,
    srPurpose,
    existingReminder,
    srLastDate,
    srLastKm,
    srAvgValue,
    srAvgUnit,
    srIntervalKm,
    srIntervalMonths,
    srAlertDays,
    entryDate,
    meterNum,
    meterAnomaly,
    srMeterResetConfirmed,
  ]);

  // Auto-sync preview for mid-cycle return visits: even if the user does NOT manually tick
  // "Enable Service Reminder", saving an entry with a valid higher odometer reading for a car
  // that already has an active/snoozed reminder will check the new running average and pull
  // the next due date earlier if the car is being driven faster than before.
  const autoSyncPreview = useMemo(() => {
    if (srEnabled || !existingReminder || meterAnomaly) return null;
    if (existingReminder.status !== 'active' && existingReminder.status !== 'snoozed') return null;
    if (meterNum <= 0 || meterNum <= existingReminder.lastServiceKm) return null;
    const visitDate = entryDate || todayISO();
    const effectiveLatestKm = Math.max(meterNum, existingReminder.latestOdometerKm);
    const effectiveLatestDate =
      meterNum >= existingReminder.latestOdometerKm
        ? visitDate
        : existingReminder.latestOdometerDate || visitDate;

    const avgRes = calculateEffectiveAvgKmPerDay({
      avgInputValue: existingReminder.avgInputValue,
      avgInputUnit: existingReminder.avgInputUnit,
      lastServiceDate: existingReminder.lastServiceDate,
      lastServiceKm: existingReminder.lastServiceKm,
      latestOdometerDate: effectiveLatestDate,
      latestOdometerKm: effectiveLatestKm,
      isNonServiceVisit: true,
    });

    const schedule = computeReminderSchedule({
      lastServiceDate: existingReminder.lastServiceDate,
      lastServiceKm: existingReminder.lastServiceKm,
      latestOdometerKm: effectiveLatestKm,
      latestOdometerDate: effectiveLatestDate,
      intervalKm: existingReminder.intervalKm || DEFAULT_INTERVAL_KM,
      intervalMonths: existingReminder.intervalMonths || DEFAULT_INTERVAL_MONTHS,
      alertDaysBefore: existingReminder.alertDaysBefore || DEFAULT_ALERT_DAYS_BEFORE,
      avgKmPerDayEffective: avgRes.avgKmPerDayEffective,
      status: existingReminder.status,
      snoozedUntilDate: existingReminder.snoozedUntilDate || '',
    });

    const oldDue = existingReminder.nextDueDate || '';
    const nothingChanged =
      effectiveLatestKm === existingReminder.latestOdometerKm &&
      effectiveLatestDate === existingReminder.latestOdometerDate &&
      schedule.nextDueDate === oldDue &&
      avgRes.avgKmPerDayEffective === existingReminder.avgKmPerDayEffective &&
      avgRes.avgSource === existingReminder.avgSource;
    if (nothingChanged) return null;

    const movedEarlier =
      Boolean(oldDue) && Boolean(schedule.nextDueDate) && schedule.nextDueDate < oldDue;

    return {
      effectiveLatestKm,
      effectiveLatestDate,
      avgRes,
      schedule,
      oldDue,
      movedEarlier,
    };
  }, [srEnabled, existingReminder, meterAnomaly, meterNum, entryDate]);

  // Compute totals cleanly (Normal or GST)
  const itemPartsSum = lineItems
    .filter((i) => i.category !== 'Labour')
    .reduce((s, i) => s + (Number(i.amount) || 0), 0);
  const itemLabourSum = lineItems
    .filter((i) => i.category === 'Labour')
    .reduce((s, i) => s + (Number(i.amount) || 0), 0);

  const partsTotal = lineItems.length > 0 ? itemPartsSum : Number(partsTotalManual) || 0;
  const labourTotal = lineItems.length > 0 ? itemLabourSum : Number(labourTotalManual) || 0;
  const otherChargesNum = Math.max(0, Number(otherCharges) || 0);
  const discountNum = Math.max(0, Number(discount) || 0);
  const gstRateNum = Math.max(0, Math.min(100, Number(gstRate) || 0));
  const totals = calculateBillTotals({
    partsTotal,
    labourTotal,
    otherCharges: otherChargesNum,
    discount: discountNum,
    billType,
    gstMode,
    gstRate: gstRateNum,
  });
  const billAmount = totals.billAmount;
  const totalAdvance = sumAdvancePayments(advancePayments);
  const finalPaidNum = Math.max(0, Number(jamaAmount) || 0);
  const balanceBeforeFinal = Math.max(0, Math.round((billAmount - totalAdvance) * 100) / 100);
  const totalReceived = Math.round((totalAdvance + finalPaidNum) * 100) / 100;
  const effectivePaid = Math.max(0, Math.min(billAmount, totalReceived));
  const dueAmount = Math.max(0, Math.round((billAmount - totalReceived) * 100) / 100);
  const excessAmount = Math.max(0, Math.round((totalReceived - billAmount) * 100) / 100);
  const prevEditAdvSum = editTarget ? sumAdvancePayments(editTarget.advancePayments) : 0;
  const prevEditFinalPaid = editTarget
    ? editTarget.finalPaidAmount !== undefined
      ? Math.max(0, Number(editTarget.finalPaidAmount) || 0)
      : Math.max(0, (Number(editTarget.totalPaid) || 0) - prevEditAdvSum)
    : 0;
  const editFinalDelta = editTarget ? Math.round((finalPaidNum - prevEditFinalPaid) * 100) / 100 : 0;
  const editPaidDelta = editFinalDelta;
  const vehiclePhotos = photos.filter((p) => p.kind !== 'bill');
  const billPhotos = photos.filter((p) => p.kind === 'bill');

  const openAddAdvanceModal = () => {
    setEditingAdvanceId(null);
    setAdvDate(todayISO());
    setAdvAmount('');
    setAdvMode('Cash');
    setAdvRef('');
    setAdvNotes('');
    setAdvError('');
    setAdvanceModalOpen(true);
  };

  const openEditAdvanceModal = (adv: AdvancePayment) => {
    setEditingAdvanceId(adv.id);
    setAdvDate(adv.date || todayISO());
    setAdvAmount(adv.amount > 0 ? String(adv.amount) : '');
    setAdvMode(adv.paymentMode || 'Cash');
    setAdvRef(adv.referenceNumber || '');
    setAdvNotes(adv.notes || '');
    setAdvError('');
    setAdvanceModalOpen(true);
  };

  const handleSaveAdvance = () => {
    setAdvError('');
    const amt = Math.round((Number(advAmount) || 0) * 100) / 100;
    if (amt <= 0) {
      setAdvError(lang === 'hi' ? 'कृपया 0 से बड़ी एडवांस राशि डालें।' : 'Please enter an advance amount greater than 0.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(advDate)) {
      setAdvError(lang === 'hi' ? 'कृपया सही तारीख चुनें।' : 'Please select a valid date.');
      return;
    }
    setFormTouched(true);
    if (editingAdvanceId) {
      setAdvancePayments((prev) =>
        prev.map((a) =>
          a.id === editingAdvanceId
            ? {
                ...a,
                date: advDate,
                amount: amt,
                paymentMode: advMode,
                referenceNumber: advRef.trim(),
                notes: advNotes.trim(),
              }
            : a
        )
      );
      onToast(lang === 'hi' ? 'एडवांस पेमेंट अपडेट हो गया।' : 'Advance payment updated.');
    } else {
      setAdvancePayments((prev) => [
        ...prev,
        {
          id: genId('adv'),
          date: advDate,
          amount: amt,
          paymentMode: advMode,
          referenceNumber: advRef.trim(),
          notes: advNotes.trim(),
        },
      ]);
      onToast(lang === 'hi' ? 'एडवांस पेमेंट जुड़ गया।' : 'Advance payment added.');
    }
    setAdvanceModalOpen(false);
    setEditingAdvanceId(null);
  };

  const handleConfirmDeleteAdvance = () => {
    if (!deleteAdvanceTarget) return;
    setFormTouched(true);
    setAdvancePayments((prev) => prev.filter((a) => a.id !== deleteAdvanceTarget.id));
    setDeleteAdvanceTarget(null);
    onToast(lang === 'hi' ? 'एडवांस पेमेंट हटाया गया।' : 'Advance payment removed.');
  };

  // Duplicate Registration Warning (non-blocking)
  const duplicateRegExists = useMemo(() => {
    const reg = registrationNumber.trim().toUpperCase();
    if (!reg || reg.length < 4) return false;
    return entries.some(
      (e) => !e.isDeleted && e.id !== editTarget?.id && e.registrationNumber.toUpperCase() === reg
    );
  }, [entries, registrationNumber, editTarget]);

  const handleBarcodeScanned = (code: string) => {
    setFormTouched(true);
    const match = partsCatalog.find((p) => p.barcode.trim().toLowerCase() === code.trim().toLowerCase());
    if (match) {
      setLineItems((prev) => [
        ...prev,
        {
          id: genId('li'),
          barcode: match.barcode,
          description: match.name,
          category: match.category,
          qty: 1,
          rate: match.rate,
          amount: match.rate,
        },
      ]);
      onToast(lang === 'hi' ? `स्कैन हुआ: ${match.name} (${formatINR(match.rate)})` : `Added: ${match.name} (${formatINR(match.rate)})`);
    } else {
      setLineItems((prev) => [
        ...prev,
        {
          id: genId('li'),
          barcode: code,
          description: `Item (${code})`,
          category: 'Part',
          qty: 1,
          rate: 0,
          amount: 0,
        },
      ]);
      onToast(
        lang === 'hi'
          ? `बारकोड ${code} जोड़ा गया — कृपया नाम व कीमत भरें।`
          : `Barcode ${code} added — please enter description & rate.`
      );
    }
  };

  const addEmptyLineItem = (category: PartCategory = 'Part') => {
    setFormTouched(true);
    setLineItems((prev) => [
      ...prev,
      { id: genId('li'), description: '', category, qty: 1, rate: 0, amount: 0 },
    ]);
  };

  const updateLineItem = (id: string, patch: Partial<LineItem>) => {
    setFormTouched(true);
    setLineItems((prev) =>
      prev.map((it) => {
        if (it.id !== id) return it;
        const merged = { ...it, ...patch };
        merged.amount = Math.max(0, (Number(merged.qty) || 0) * (Number(merged.rate) || 0));
        return merged;
      })
    );
  };

  const handlePhotoUpload = async (file: File | undefined, kind: 'vehicle' | 'bill') => {
    if (!file) return;
    if (photos.length >= 12) {
      setFormError(lang === 'hi' ? 'अधिकतम 12 फोटो जोड़ी जा सकती हैं।' : 'Maximum 12 photos allowed per entry.');
      return;
    }
    setUploadingPhoto(true);
    try {
      const { fullBlob, thumbDataUrl, originalSizeKB, compressedSizeKB } = await compressImage(file);
      let driveFileId = '';
      let driveViewUrl = '';
      if (getDriveAccessToken()) {
        try {
          const folders = await getGarageDriveFolders(false);
          const regSafe = (registrationNumber || 'vehicle').replace(/[^a-zA-Z0-9_-]/g, '');
          const uploaded = await uploadBlobToDrive(
            fullBlob,
            `${regSafe}_${kind}_${Date.now()}.jpg`,
            'image/jpeg',
            folders.photosId,
            false
          );
          driveFileId = uploaded.id;
          driveViewUrl = uploaded.webViewLink || '';
        } catch {
          // Offline or Drive token expired; keep local thumbnail safely
        }
      }
      setFormTouched(true);
      setPhotos((prev) => [
        ...prev,
        {
          id: genId('ph'),
          label: `${kind === 'bill' ? 'Bill' : 'Vehicle'} ${prev.length + 1}`,
          kind,
          driveFileId,
          driveViewUrl,
          thumbDataUrl,
          originalSizeKB,
          compressedSizeKB,
          uploadedAt: new Date().toISOString(),
        },
      ]);
      const sizeInfo = `${originalSizeKB}KB → ${compressedSizeKB}KB`;
      onToast(
        driveFileId
          ? lang === 'hi'
            ? `फोटो Google Drive में सेव (${sizeInfo})`
            : `Photo saved to Drive (${sizeInfo})`
          : lang === 'hi'
          ? `फोटो कंप्रेस होकर जुड़ गई (${sizeInfo})`
          : `Photo compressed & attached (${sizeInfo})`
      );
    } catch (err) {
      setFormError((err as Error).message);
    } finally {
      setUploadingPhoto(false);
    }
  };

  const closeFormImmediate = () => {
    setShowForm(false);
    onClearEditTarget();
    resetForm();
  };

  const handleCloseForm = () => {
    if (formTouched && onRequestCloseForm) {
      onRequestCloseForm(closeFormImmediate);
      return;
    }
    closeFormImmediate();
  };

  const performSave = async (): Promise<boolean> => {
    setFormError('');
    setFieldErrors({});
    if (editTarget && !canEdit) {
      setFormError(t.entry.adminOnlyNote);
      onRequestAdminUnlock?.();
      return false;
    }
    const errs: Record<string, string> = {};
    const billNum = Math.floor(Number(billNumber) || 0);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(entryDate)) {
      errs.entryDate = lang === 'hi' ? 'कृपया सही एंट्री तारीख चुनें।' : 'Please select a valid entry date.';
    }
    if (billNum <= 0) {
      errs.billNumber = lang === 'hi' ? 'सही Numeric बिल नंबर डालें।' : 'Please enter a valid numeric bill number.';
    } else {
      // Duplicate Bill Number prevention
      const dupBill = entries.find((ent) => !ent.isDeleted && ent.id !== editTarget?.id && ent.billNumber === billNum);
      if (dupBill) {
        errs.billNumber = t.entry.duplicateBillError;
      }
    }
    const selectedBazar = activeCarBazars.find((cb) => cb.id === carBazarId);
    if (customerType === 'CarBazar' && !carBazarId) {
      errs.carBazarId = lang === 'hi' ? 'कृपया डीलर खाता चुनें।' : 'Please select a Dealer Account.';
    }
    if (!registrationNumber.trim()) {
      errs.registrationNumber = lang === 'hi' ? 'कृपया गाड़ी नंबर दर्ज करें।' : 'Please enter the registration number.';
    }
    if (!vehicleName.trim()) {
      errs.vehicleName = lang === 'hi' ? 'कृपया गाड़ी का नाम / मॉडल दर्ज करें।' : 'Please enter the vehicle name / model.';
    }
    if (!ownerName.trim() && !(customerType === 'CarBazar' && selectedBazar)) {
      errs.ownerName = lang === 'hi' ? 'कृपया मालिक / ग्राहक का नाम दर्ज करें।' : 'Please enter the car owner name.';
    }
    const contactErr = validateStoredPhone(contactNumber, contactCountryCode, lang);
    if (contactErr) {
      errs.contactNumber = contactErr;
    }
    const altContactErr = validateStoredPhone(alternateContactNumber, altContactCountryCode, lang);
    if (altContactErr) {
      errs.alternateContactNumber = altContactErr;
    }

    const firstKey = Object.keys(errs)[0];
    if (firstKey) {
      setFieldErrors(errs);
      const isPhoneOrBillErr =
        firstKey === 'contactNumber' ||
        firstKey === 'alternateContactNumber' ||
        firstKey === 'billNumber';
      setFormError(
        lang === 'hi' && !isPhoneOrBillErr
          ? 'कृपया लाल निशान (*) वाली सभी अनिवार्य जानकारी सही से भरें।'
          : errs[firstKey]
      );
      scrollToFormField(firstKey);
      return false;
    }

    setSaving(true);
    try {
      const cleanItems = lineItems.filter((it) => it.description.trim() || it.amount > 0);
      const payload = {
        entryDate,
        year: Number(entryDate.slice(0, 4)) || new Date().getFullYear(),
        registrationNumber: registrationNumber.trim().toUpperCase(),
        vehicleName: vehicleName.trim(),
        vehicleCompany: vehicleCompany.trim(),
        workDetails:
          workDetails.trim() ||
          cleanItems
            .map((i) => i.description)
            .filter(Boolean)
            .join(', '),
        customerType,
        carBazarId: customerType === 'CarBazar' ? carBazarId : '',
        carBazarName: customerType === 'CarBazar' ? selectedBazar?.name || '' : '',
        ownerName: ownerName.trim() || selectedBazar?.ownerName || selectedBazar?.name || 'Customer',
        contactNumber: contactNumber.trim() || selectedBazar?.contactNumber || '',
        alternateContactNumber: alternateContactNumber.trim(),
        address: address.trim() || selectedBazar?.address || '',
        billNumber: billNum,
        billType,
        customerGstin: billType === 'GST' ? customerGstin.trim().toUpperCase() : '',
        hsnSac: billType === 'GST' ? hsnSac.trim() : '',
        gstMode,
        gstRate: billType === 'GST' ? gstRateNum : 0,
        taxableAmount: totals.taxableAmount,
        cgst: totals.cgst,
        sgst: totals.sgst,
        igst: totals.igst,
        totalGst: totals.totalGst,
        meterReading: Number(meterReading) || 0,
        partsTotal,
        labourTotal,
        otherCharges: otherChargesNum,
        discount: discountNum,
        billAmount,
        paymentMode,
        advancePayments,
        advanceTotal: totalAdvance,
        finalPaidAmount: finalPaidNum,
        mechanicName: mechanicName.trim(),
        status: deliveryDate.trim() ? 'Delivered' : status,
        deliveryDate: status === 'Delivered' ? deliveryDate.trim() || todayISO() : deliveryDate.trim(),
        remarks: remarks.trim(),
        lineItems: cleanItems,
        photos,
      };

      let savedEntryId = editTarget?.id || '';
      if (editTarget) {
        await updateVehicleEntry(
          uid,
          editTarget,
          { ...payload, totalPaid: effectivePaid },
          userEmail,
          {
            paymentDate: jamaDate || todayISO(),
            referenceNumber: paymentRef.trim(),
          }
        );
        onClearEditTarget();
        onToast(
          editPaidDelta > 0
            ? lang === 'hi'
              ? `बिल #${billNum} अपडेट हो गया (${formatINR(editPaidDelta)} पेमेंट दर्ज)!`
              : `Bill #${billNum} updated (${formatINR(editPaidDelta)} payment recorded)!`
            : lang === 'hi'
            ? `बिल #${billNum} अपडेट हो गया!`
            : `Bill #${billNum} updated!`
        );
      } else {
        savedEntryId = await createVehicleEntry(
          uid,
          payload,
          {
            amount: finalPaidNum,
            date: jamaDate || entryDate,
            mode: paymentMode,
            referenceNumber: paymentRef.trim(),
          },
          profile.nextBillNumber || 1,
          userEmail
        );
        onToast(t.entry.savedSuccess);
        onEntryCreated?.();
      }

      // Upsert Service Reminder if enabled and normalized registration number is valid
      if (srEnabled && normalizedReg && reminderPreview && (!meterAnomaly || srMeterResetConfirmed || reminderPreview.isFull)) {
        const nowIso = new Date().toISOString();
        const isFull = reminderPreview.isFull;
        const nextStatus: ServiceReminder['status'] = isFull
          ? 'active'
          : existingReminder?.status === 'snoozed'
          ? 'snoozed'
          : existingReminder?.status === 'paused' || existingReminder?.status === 'off'
          ? existingReminder.status
          : 'active';

        const reminderDoc: ServiceReminder = {
          id: normalizedReg,
          ownerUid: uid,
          registrationNumber: payload.registrationNumber,
          normalizedRegNo: normalizedReg,
          vehicleName: payload.vehicleName,
          vehicleCompany: payload.vehicleCompany,
          ownerName: payload.ownerName,
          contactNumber: payload.contactNumber,
          alternateContactNumber: payload.alternateContactNumber,
          address: payload.address,
          customerType: payload.customerType,
          carBazarId: payload.carBazarId,
          carBazarName: payload.carBazarName,
          lastServiceDate: reminderPreview.baseLastDate,
          lastServiceKm: reminderPreview.baseLastKm,
          lastServiceEntryId: isFull ? savedEntryId : existingReminder?.lastServiceEntryId || savedEntryId,
          latestOdometerKm: reminderPreview.effectiveLatestKm,
          latestOdometerDate: reminderPreview.effectiveLatestDate,
          latestEntryId: savedEntryId || existingReminder?.latestEntryId || '',
          intervalKm: Math.max(100, Math.round(Number(srIntervalKm) || DEFAULT_INTERVAL_KM)),
          intervalMonths: Math.max(1, Math.round(Number(srIntervalMonths) || DEFAULT_INTERVAL_MONTHS)),
          alertDaysBefore: Math.max(1, Math.min(90, Math.round(Number(srAlertDays) || DEFAULT_ALERT_DAYS_BEFORE))),
          avgInputUnit: srAvgUnit,
          avgInputValue: Math.max(0, Number(srAvgValue) || 0),
          avgKmPerDayManual: reminderPreview.avgRes.avgKmPerDayManual,
          avgKmPerDayEffective: reminderPreview.avgRes.avgKmPerDayEffective,
          avgSource: reminderPreview.avgRes.avgSource,
          nextDueKm: reminderPreview.schedule.nextDueKm,
          nextDueByKmDate: reminderPreview.schedule.nextDueByKmDate,
          nextDueByTimeDate: reminderPreview.schedule.nextDueByTimeDate,
          nextDueDate: reminderPreview.schedule.nextDueDate,
          dueReason: reminderPreview.schedule.dueReason,
          alertStartDate: reminderPreview.schedule.alertStartDate,
          status: nextStatus,
          snoozedUntilDate: nextStatus === 'snoozed' ? existingReminder?.snoozedUntilDate || '' : '',
          snoozeNote: nextStatus === 'snoozed' ? existingReminder?.snoozeNote || '' : '',
          inactiveReason:
            nextStatus === 'paused' || nextStatus === 'off' ? existingReminder?.inactiveReason || '' : '',
          inactiveAt:
            nextStatus === 'paused' || nextStatus === 'off' ? existingReminder?.inactiveAt || '' : '',
          lastReminderSentAt: existingReminder?.lastReminderSentAt || '',
          lastReminderCount: existingReminder?.lastReminderCount || 0,
          serviceCycleCount: isFull
            ? (existingReminder?.serviceCycleCount || 0) + 1
            : existingReminder?.serviceCycleCount || 1,
          serviceNotes: srNotes.trim(),
          createdAt: existingReminder?.createdAt || nowIso,
          updatedAt: nowIso,
        };
        try {
          await upsertServiceReminder(uid, reminderDoc);
        } catch {
          // Entry is already saved safely; notify user if reminder sync failed
          onToast(
            lang === 'hi'
              ? 'एंट्री सेव हो गई, लेकिन सर्विस रिमाइंडर अपडेट नहीं हो सका।'
              : 'Entry saved, but failed to update service reminder.'
          );
        }
      } else if (existingReminder && autoSyncPreview && normalizedReg) {
        const nowIso = new Date().toISOString();
        const syncedDoc: ServiceReminder = {
          ...existingReminder,
          latestOdometerKm: autoSyncPreview.effectiveLatestKm,
          latestOdometerDate: autoSyncPreview.effectiveLatestDate,
          latestEntryId: savedEntryId || existingReminder.latestEntryId || '',
          avgKmPerDayManual: autoSyncPreview.avgRes.avgKmPerDayManual,
          avgKmPerDayEffective: autoSyncPreview.avgRes.avgKmPerDayEffective,
          avgSource: autoSyncPreview.avgRes.avgSource,
          nextDueKm: autoSyncPreview.schedule.nextDueKm,
          nextDueByKmDate: autoSyncPreview.schedule.nextDueByKmDate,
          nextDueByTimeDate: autoSyncPreview.schedule.nextDueByTimeDate,
          nextDueDate: autoSyncPreview.schedule.nextDueDate,
          dueReason: autoSyncPreview.schedule.dueReason,
          alertStartDate: autoSyncPreview.schedule.alertStartDate,
          updatedAt: nowIso,
        };
        try {
          await upsertServiceReminder(uid, syncedDoc);
          onToast(
            autoSyncPreview.movedEarlier
              ? lang === 'hi'
                ? `नई रीडिंग से औसत बढ़ा — अगली सर्विस अब ${formatDateDisplay(autoSyncPreview.schedule.nextDueDate)} को दिखेगी!`
                : `Higher running pace detected — next service moved earlier to ${formatDateDisplay(autoSyncPreview.schedule.nextDueDate)}!`
              : lang === 'hi'
              ? `सर्विस रिमाइंडर नई मीटर रीडिंग (${autoSyncPreview.effectiveLatestKm.toLocaleString('en-IN')} KM) से अपडेट हो गया।`
              : `Service reminder updated with new meter reading (${autoSyncPreview.effectiveLatestKm.toLocaleString('en-IN')} KM).`
          );
        } catch {
          // Entry is already saved safely
        }
      }

      resetForm();
      setShowForm(false);
      return true;
    } catch (err) {
      setFormError(
        formatFirestoreErrorMessage(
          err,
          lang,
          'एंट्री सेव नहीं हो सकी (अनुमति त्रुटि)। कृपया पेज रिफ्रेश करके दोबारा लॉगिन करें और पुनः प्रयास करें।',
          'Could not save entry (permission error). Please refresh the page, sign in again, and retry.'
        )
      );
      return false;
    } finally {
      setSaving(false);
    }
  };

  if (saveActionRef) {
    saveActionRef.current = performSave;
  }

  useEffect(() => {
    return () => {
      if (saveActionRef) {
        saveActionRef.current = null;
      }
    };
  }, [saveActionRef]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await performSave();
  };

  const filteredList = useMemo(() => {
    const matched = entries
      .filter((e) => !e.isDeleted)
      .filter((e) => (selectedYear === 'all' ? true : e.year === selectedYear))
      .filter((e) => (statusFilter === 'ALL' ? true : e.status === statusFilter))
      .filter((e) => (typeFilter === 'ALL' ? true : e.customerType === typeFilter));
    return sortEntries(matched, sortKey);
  }, [entries, selectedYear, statusFilter, typeFilter, sortKey]);

  return (
    <div className="space-y-5">
      {/* Header Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">{t.entry.title}</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {selectedYear === 'all' ? t.dashboard.allYears : `${t.dashboard.yearLabel} ${selectedYear}`}
            {!showForm && (
              <>
                {' · '}
                {filteredList.length} {lang === 'hi' ? 'गाड़ियां' : 'entries'}
              </>
            )}
          </p>
        </div>
        {!showForm && canCreate && (
          <button
            type="button"
            onClick={() => {
              onClearEditTarget();
              resetForm();
              setShowForm(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            {t.entry.newEntry}
          </button>
        )}
      </div>

      {/* Entry Form */}
      {showForm && (
        <form
          noValidate
          onSubmit={handleSubmit}
          onChange={() => setFormTouched(true)}
          className="rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 p-5 space-y-5"
        >
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 truncate">
              {editTarget ? `${t.entry.editEntry} #${editTarget.billNumber}` : t.entry.newEntry}
            </h3>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="submit"
                disabled={saving || uploadingPhoto || (Boolean(editTarget) && !canEdit)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                {saving ? t.common.loading : editTarget ? t.entry.updateEntry : t.entry.saveEntry}
              </button>
              <button
                type="button"
                onClick={handleCloseForm}
                className="p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                aria-label={t.common.close}
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {formError && (
            <div className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:text-red-300">
              {formError}
            </div>
          )}

          {duplicateRegExists && (
            <div className="rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/40 px-3.5 py-2.5 text-xs font-medium text-amber-800 dark:text-amber-300">
              {t.entry.duplicateRegWarning}
            </div>
          )}

          {editTarget && !canEdit && (
            <div className="rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/40 px-3.5 py-2.5 text-xs font-medium text-amber-800 dark:text-amber-300 flex items-center justify-between gap-2">
              <span>{t.entry.adminOnlyNote}</span>
              {onRequestAdminUnlock && (
                <button
                  type="button"
                  onClick={onRequestAdminUnlock}
                  className="px-2.5 py-1 rounded bg-amber-700 text-white text-[11px] font-semibold cursor-pointer"
                >
                  {t.settings.unlockAdmin}
                </button>
              )}
            </div>
          )}

          {/* Hidden Photo Inputs (shared across single upload buttons & modal) */}
          <input ref={vehicleCamRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { handlePhotoUpload(e.target.files?.[0], 'vehicle'); e.target.value = ''; }} />
          <input ref={vehicleGalRef} type="file" accept="image/*" className="hidden" onChange={(e) => { handlePhotoUpload(e.target.files?.[0], 'vehicle'); e.target.value = ''; }} />
          <input ref={billCamRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { handlePhotoUpload(e.target.files?.[0], 'bill'); e.target.value = ''; }} />
          <input ref={billGalRef} type="file" accept="image/*" className="hidden" onChange={(e) => { handlePhotoUpload(e.target.files?.[0], 'bill'); e.target.value = ''; }} />

          {/* SECTION 1 — Vehicle & Customer Details */}
          <div className="space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-slate-100 dark:border-slate-800/80">
              <span className="text-xs font-bold uppercase tracking-wider text-blue-700 dark:text-blue-400">
                {lang === 'hi' ? '1. गाड़ी और ग्राहक विवरण' : '1. Vehicle & Customer Details'}
              </span>
              <FormLegend lang={lang} />
            </div>

            {/* 1. Bill Type */}
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">{t.entry.billType}:</span>
              <div className="inline-flex p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
                {(['Normal', 'GST'] as BillType[]).map((bt) => (
                  <button
                    key={bt}
                    type="button"
                    onClick={() => {
                      setFormTouched(true);
                      setBillType(bt);
                    }}
                    className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                      billType === bt
                        ? 'bg-white dark:bg-[#131A26] text-blue-700 dark:text-blue-400'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {bt === 'Normal' ? t.entry.normalBill : t.entry.gstBill}
                  </button>
                ))}
              </div>
            </div>

            {billType === 'GST' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 rounded-xl bg-blue-50/60 dark:bg-blue-950/20 border border-blue-200 dark:border-blue-900/50 p-3.5">
                <Field label={t.entry.customerGstin} optional lang={lang}>
                  <input
                    type="text"
                    value={customerGstin}
                    onChange={(e) => setCustomerGstin(e.target.value.toUpperCase())}
                    placeholder="08ABCDE1234F1Z5"
                    className={`${inputCls} font-mono uppercase`}
                  />
                </Field>
                <Field label={t.entry.hsnSac} optional lang={lang}>
                  <input
                    type="text"
                    value={hsnSac}
                    onChange={(e) => setHsnSac(e.target.value)}
                    placeholder="998729"
                    className={`${inputCls} font-mono`}
                  />
                </Field>
                <Field label={t.entry.gstMode}>
                  <select value={gstMode} onChange={(e) => setGstMode(e.target.value as GstMode)} className={inputCls}>
                    <option value="CGST_SGST">CGST + SGST (Intra-State)</option>
                    <option value="IGST">IGST (Inter-State)</option>
                  </select>
                </Field>
                <Field label={t.entry.gstRate}>
                  <select value={gstRate} onChange={(e) => setGstRate(e.target.value)} className={`${inputCls} font-mono`}>
                    <option value="0">0%</option>
                    <option value="5">5%</option>
                    <option value="12">12%</option>
                    <option value="18">18%</option>
                    <option value="28">28%</option>
                  </select>
                </Field>
              </div>
            )}

            {/* 2. Entry Date, 3. Bill Number, 4. Customer Type (+ Dealer Account) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              <Field label={t.entry.entryDate} required fieldName="entryDate" error={fieldErrors.entryDate}>
                <input
                  type="date"
                  required
                  value={entryDate}
                  onChange={(e) => {
                    setEntryDate(e.target.value);
                    clearFieldError('entryDate');
                  }}
                  className={fieldErrors.entryDate ? inputErrCls : inputCls}
                />
              </Field>
              <Field label={t.entry.billNumber} required fieldName="billNumber" error={fieldErrors.billNumber}>
                <input
                  type="number"
                  required
                  min={1}
                  step={1}
                  value={billNumber}
                  onChange={(e) => {
                    setBillNumber(e.target.value);
                    clearFieldError('billNumber');
                  }}
                  className={`${fieldErrors.billNumber ? inputErrCls : inputCls} font-mono tabular-nums`}
                />
              </Field>
              <Field label={t.entry.customerType}>
                <select
                  value={customerType}
                  onChange={(e) => {
                    const next = e.target.value as CustomerType;
                    setCustomerType(next);
                    if (next !== 'CarBazar') clearFieldError('carBazarId');
                  }}
                  className={inputCls}
                >
                  <option value="General">{t.entry.generalCustomer}</option>
                  <option value="CarBazar">{t.entry.carBazarCustomer}</option>
                </select>
              </Field>
              {customerType === 'CarBazar' && (
                <Field label={t.entry.selectCarBazar} required fieldName="carBazarId" error={fieldErrors.carBazarId}>
                  <select
                    required
                    value={carBazarId}
                    onChange={(e) => {
                      const id = e.target.value;
                      setCarBazarId(id);
                      clearFieldError('carBazarId');
                      const acc = activeCarBazars.find((c) => c.id === id);
                      if (acc && !ownerName) {
                        setOwnerName(acc.ownerName || acc.name);
                        clearFieldError('ownerName');
                        setContactNumber(acc.contactNumber);
                        setContactCountryCode(parseStoredPhone(acc.contactNumber).country.code);
                        clearFieldError('contactNumber');
                        setAddress(acc.address);
                      }
                    }}
                    className={fieldErrors.carBazarId ? inputErrCls : inputCls}
                  >
                    <option value="">{lang === 'hi' ? '-- चुनें --' : '-- Select --'}</option>
                    {activeCarBazars.map((cb) => (
                      <option key={cb.id} value={cb.id}>
                        {cb.name}
                      </option>
                    ))}
                  </select>
                </Field>
              )}
            </div>

            {/* Smart Autofill Banner — shown right here when triggered by Registration Number */}
            {!editTarget && autofillSource && autofillTrigger !== 'phone' && (
              <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/80 bg-emerald-50/80 dark:bg-emerald-950/30 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 min-w-0 text-emerald-900 dark:text-emerald-200">
                  <History className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
                  <div className="min-w-0">
                    <span className="font-bold">
                      {lang === 'hi'
                        ? 'पुराना रिकॉर्ड मिला — ऑटोफिल किया गया (संपादित किया जा सकता है)'
                        : 'Previous record found — Autofilled (Editable)'}
                    </span>
                    <span className="ml-1.5 text-[11px] text-emerald-800/80 dark:text-emerald-300/80 font-mono">
                      ({autofillSource.registrationNumber} · {formatDateDisplay(autofillSource.entryDate)})
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleConfirmAutofill}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold cursor-pointer shadow-xs transition-colors"
                  >
                    <Check className="w-3.5 h-3.5" />
                    {lang === 'hi' ? 'ठीक है (OK)' : 'OK'}
                  </button>
                  <button
                    type="button"
                    onClick={handleClearAutofill}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-[#0B0F19] hover:bg-emerald-100/70 dark:hover:bg-emerald-900/40 text-emerald-800 dark:text-emerald-200 text-[11px] font-semibold cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    {lang === 'hi' ? 'नहीं (ऑटोफिल हटाएं)' : 'No (Keep Mine)'}
                  </button>
                </div>
              </div>
            )}

            {/* 5. Reg No, 6. Vehicle Name, 7. Vehicle Company, 8. Meter Reading */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              <Field label={t.entry.regNumber} required fieldName="registrationNumber" error={fieldErrors.registrationNumber}>
                <input
                  type="text"
                  required
                  value={registrationNumber}
                  onChange={(e) => {
                    const nextVal = e.target.value.toUpperCase();
                    setRegistrationNumber(nextVal);
                    clearFieldError('registrationNumber');
                    if (autofillDismissedKey.startsWith('reg:') && autofillDismissedKey !== `reg:${normalizeRegNo(nextVal)}`) {
                      setAutofillDismissedKey('');
                    }
                  }}
                  placeholder="RJ14AB1234"
                  className={`${fieldErrors.registrationNumber ? inputErrCls : inputCls} font-mono uppercase`}
                />
              </Field>
              <Field label={t.entry.vehicleName} required fieldName="vehicleName" error={fieldErrors.vehicleName}>
                <input
                  type="text"
                  required
                  value={vehicleName}
                  onChange={(e) => {
                    setVehicleName(e.target.value);
                    clearFieldError('vehicleName');
                  }}
                  placeholder="Swift / Creta / Scorpio"
                  className={fieldErrors.vehicleName ? inputErrCls : inputCls}
                />
              </Field>
              <Field label={t.entry.vehicleCompany} optional lang={lang}>
                <input
                  type="text"
                  value={vehicleCompany}
                  onChange={(e) => setVehicleCompany(e.target.value)}
                  placeholder="Maruti / Hyundai / Tata"
                  className={inputCls}
                />
              </Field>
              <Field label={t.entry.meterReading} optional lang={lang}>
                <input
                  type="number"
                  min={0}
                  value={meterReading}
                  onChange={(e) => setMeterReading(e.target.value)}
                  placeholder="45200"
                  className={`${inputCls} font-mono tabular-nums`}
                />
              </Field>
            </div>

            {/* 9. Car Owner Name, 10. Contact, 11. Alternate Contact, 12. Address */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              <Field label={t.entry.ownerName} required fieldName="ownerName" error={fieldErrors.ownerName}>
                <input
                  type="text"
                  required
                  value={ownerName}
                  onChange={(e) => {
                    setOwnerName(e.target.value);
                    clearFieldError('ownerName');
                  }}
                  className={fieldErrors.ownerName ? inputErrCls : inputCls}
                />
              </Field>
              <Field
                label={t.entry.contactNumber}
                optional
                lang={lang}
                fieldName="contactNumber"
                error={fieldErrors.contactNumber}
              >
                <PhoneNumberInput
                  lang={lang}
                  value={contactNumber}
                  countryCode={contactCountryCode}
                  onCountryChange={(nextCode) => {
                    setContactCountryCode(nextCode);
                    clearFieldError('contactNumber');
                    setFormTouched(true);
                  }}
                  onChange={(storedVal) => {
                    setContactNumber(storedVal);
                    clearFieldError('contactNumber');
                    setFormTouched(true);
                    if (autofillDismissedKey.startsWith('phone:') && autofillDismissedKey !== `phone:${last10Digits(storedVal)}`) {
                      setAutofillDismissedKey('');
                    }
                    if (appliedAutofillPhoneRef.current && appliedAutofillPhoneRef.current !== last10Digits(storedVal)) {
                      appliedAutofillPhoneRef.current = '';
                    }
                  }}
                  hasError={Boolean(fieldErrors.contactNumber)}
                />
              </Field>
              <Field
                label={t.entry.alternateContactNumber}
                optional
                lang={lang}
                fieldName="alternateContactNumber"
                error={fieldErrors.alternateContactNumber}
              >
                <PhoneNumberInput
                  lang={lang}
                  value={alternateContactNumber}
                  countryCode={altContactCountryCode}
                  onCountryChange={(nextCode) => {
                    setAltContactCountryCode(nextCode);
                    clearFieldError('alternateContactNumber');
                    setFormTouched(true);
                  }}
                  onChange={(storedVal) => {
                    setAlternateContactNumber(storedVal);
                    clearFieldError('alternateContactNumber');
                    setFormTouched(true);
                  }}
                  hasError={Boolean(fieldErrors.alternateContactNumber)}
                />
              </Field>
              <Field label={t.entry.address} optional lang={lang}>
                <input type="text" value={address} onChange={(e) => setAddress(e.target.value)} className={inputCls} />
              </Field>
            </div>

            {/* Smart Autofill Banner — shown RIGHT UNDER Mobile Number when triggered by phone so it's visible on screen */}
            {!editTarget && autofillSource && autofillTrigger === 'phone' && (
              <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/80 bg-emerald-50/80 dark:bg-emerald-950/30 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 min-w-0 text-emerald-900 dark:text-emerald-200">
                  <History className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
                  <div className="min-w-0">
                    <span className="font-bold">
                      {lang === 'hi'
                        ? 'पुराना रिकॉर्ड मिला — खाली फील्ड ऑटोफिल किए गए'
                        : 'Previous record found — blank fields autofilled'}
                    </span>
                    <span className="ml-1.5 text-[11px] text-emerald-800/80 dark:text-emerald-300/80 font-mono">
                      ({autofillSource.ownerName} · {autofillSource.registrationNumber} · {formatDateDisplay(autofillSource.entryDate)})
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleConfirmAutofill}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold cursor-pointer shadow-xs transition-colors"
                  >
                    <Check className="w-3.5 h-3.5" />
                    {lang === 'hi' ? 'ठीक है (OK)' : 'OK'}
                  </button>
                  <button
                    type="button"
                    onClick={handleClearAutofill}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-[#0B0F19] hover:bg-emerald-100/70 dark:hover:bg-emerald-900/40 text-emerald-800 dark:text-emerald-200 text-[11px] font-semibold cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    {lang === 'hi' ? 'नहीं (ऑटोफिल हटाएं)' : 'No (Keep Mine)'}
                  </button>
                </div>
              </div>
            )}

            {/* Multi-Vehicle Picker — shown RIGHT UNDER Mobile Number when 2+ cars share this number */}
            {!editTarget && autofillMatches.length >= 2 && (
              <div className="rounded-xl border border-blue-200 dark:border-blue-800/80 bg-blue-50/70 dark:bg-blue-950/25 p-3 space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-blue-900 dark:text-blue-200">
                    {lang === 'hi'
                      ? `इस नंबर पर ${autofillMatches.length} पुरानी गाड़ियां मिलीं — चुनें या नई जारी रखें:`
                      : `${autofillMatches.length} previous vehicles found for this number — pick one or keep yours:`}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setAutofillDismissedKey(`phone:${last10Digits(contactNumber)}`);
                      setAutofillMatches([]);
                    }}
                    className="text-[11px] font-semibold text-blue-700 dark:text-blue-300 hover:underline cursor-pointer shrink-0"
                  >
                    {lang === 'hi' ? 'नहीं / यही रखें' : 'No / Keep Mine'}
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {autofillMatches.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => applyAutofillFromEntry(m, 'phone', true)}
                      className="text-left rounded-lg border border-blue-200 dark:border-blue-800 bg-white dark:bg-[#0B0F19] hover:border-blue-500 px-3 py-2 cursor-pointer transition-colors"
                    >
                      <div className="text-xs font-mono font-bold text-blue-800 dark:text-blue-300 truncate">
                        {m.registrationNumber}
                      </div>
                      <div className="text-[11px] text-slate-700 dark:text-slate-300 truncate">
                        {[m.vehicleCompany, m.vehicleName].filter(Boolean).join(' ') || '—'} · {m.ownerName}
                      </div>
                      <div className="text-[10px] text-slate-400 font-mono">
                        {lang === 'hi' ? 'अंतिम एंट्री:' : 'Last visit:'} {formatDateDisplay(m.entryDate)}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* 13. Work Details (multiline) */}
            <Field label={t.entry.workDetails} optional lang={lang}>
              <textarea
                rows={3}
                value={workDetails}
                onChange={(e) => setWorkDetails(e.target.value)}
                placeholder={lang === 'hi' ? 'जैसे: फुल सर्विस, ऑयल चेंज, ब्रेक पैड...' : 'e.g. Full service, Oil change, Brake pads...'}
                className={inputCls}
              />
            </Field>

            {/* 14. Mechanic / Staff Name */}
            <Field label={t.entry.mechanicName} optional lang={lang}>
              <MechanicStaffPicker
                lang={lang}
                value={mechanicName}
                onChange={(nextVal) => {
                  setMechanicName(nextVal);
                  setFormTouched(true);
                }}
                staffMembers={staffMembers}
                garageMembers={garageMembers}
                garageAdminUid={uid}
                disabled={Boolean(editTarget) && !canEdit}
              />
            </Field>
          </div>

          {/* SECTION 2 — Vehicle Photo (Single Upload Button) */}
          <div className="rounded-xl bg-slate-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 p-3.5 sm:p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                {lang === 'hi' ? 'गाड़ी की फोटो (Vehicle Photo)' : 'Vehicle Photo'}
              </span>
              <button
                type="button"
                disabled={uploadingPhoto}
                onClick={() => setPhotoMenuKind('vehicle')}
                className="inline-flex items-center justify-center gap-2 px-4 h-10 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#131A26] hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-200 disabled:opacity-60 cursor-pointer"
              >
                <Upload className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                {uploadingPhoto
                  ? t.common.loading
                  : lang === 'hi'
                  ? 'गाड़ी फोटो अपलोड करें'
                  : 'Upload Vehicle Photo'}
              </button>
            </div>
            {vehiclePhotos.length > 0 && (
              <div className="grid grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5">
                {vehiclePhotos.map((ph) => (
                  <div key={ph.id} className="relative rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                    <img src={ph.thumbDataUrl} alt={ph.label} referrerPolicy="no-referrer" className="w-full h-16 object-cover" />
                    {ph.compressedSizeKB ? (
                      <div className="px-1.5 py-0.5 text-[10px] font-mono text-slate-600 dark:text-slate-400 truncate">
                        {ph.compressedSizeKB}KB
                      </div>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => {
                        setFormTouched(true);
                        setPhotos((prev) => prev.filter((x) => x.id !== ph.id));
                      }}
                      className="absolute top-1 right-1 p-0.5 rounded bg-black/70 text-white cursor-pointer"
                      aria-label={t.common.delete}
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* SECTION 3 — Vehicle Status & Service Reminder */}
          <div className="space-y-3.5">
            <Field label={t.entry.status}>
              <select
                value={status}
                onChange={(e) => {
                  const next = e.target.value as VehicleStatus;
                  setStatus(next);
                  if (next === 'Delivered' && !deliveryDate) {
                    setDeliveryDate(todayISO());
                  } else if (next !== 'Delivered' && deliveryDate) {
                    setDeliveryDate('');
                  }
                }}
                className={inputCls}
              >
                {(['Pending', 'In Repair', 'Ready', 'Delivered'] as VehicleStatus[]).map((s) => (
                  <option key={s} value={s}>{statusLabels[s][lang]}</option>
                ))}
              </select>
            </Field>

            {/* Smart Service Reminder Section (immediately below Vehicle Status) */}
            <div className="rounded-xl border border-purple-200 dark:border-purple-800/80 bg-purple-50/50 dark:bg-purple-950/20 p-3.5 sm:p-4 space-y-3">
              {existingReminder && (
                <div className="rounded-lg bg-white dark:bg-[#0B0F19] border border-purple-200 dark:border-purple-800 px-3 py-2 text-xs flex flex-wrap items-center justify-between gap-2">
                  <div className="text-slate-700 dark:text-slate-200">
                    <strong className="text-purple-800 dark:text-purple-300">{t.serviceReminder.entryExistingBanner}:</strong>{' '}
                    {t.serviceReminder.lastService}: {formatDateDisplay(existingReminder.lastServiceDate)} ({existingReminder.lastServiceKm.toLocaleString('en-IN')} KM) ·{' '}
                    {t.serviceReminder.nextDueDate}: <strong className="font-mono">{formatDateDisplay(existingReminder.nextDueDate)}</strong>
                  </div>
                  <span className="px-2 py-0.5 rounded-md bg-purple-100 dark:bg-purple-900/60 text-purple-900 dark:text-purple-200 text-[10px] font-bold uppercase">
                    {existingReminder.status}
                  </span>
                </div>
              )}

              {autoSyncPreview && (
                <div
                  className={`rounded-lg border px-3 py-2 text-xs leading-relaxed ${
                    autoSyncPreview.movedEarlier
                      ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200'
                      : 'bg-blue-50 dark:bg-blue-950/40 border-blue-200 dark:border-blue-800 text-blue-900 dark:text-blue-200'
                  }`}
                >
                  <div className="font-semibold">
                    {autoSyncPreview.movedEarlier
                      ? lang === 'hi'
                        ? 'तेज़ रनिंग मिली — रिमाइंडर अपने-आप पहले आएगा!'
                        : 'Faster running pace detected — reminder will move earlier!'
                      : lang === 'hi'
                      ? 'नई मीटर रीडिंग से रिमाइंडर अपने-आप अपडेट होगा'
                      : 'Service reminder will auto-update with new meter reading'}
                  </div>
                  <div className="mt-0.5 text-[11px] opacity-90">
                    {lang === 'hi' ? 'औसत' : 'Avg'}:{' '}
                    <strong className="font-mono">
                      {Math.round(autoSyncPreview.avgRes.avgKmPerDayEffective * 30).toLocaleString('en-IN')} KM/
                      {lang === 'hi' ? 'माह' : 'mo'}
                    </strong>{' '}
                    ({autoSyncPreview.avgRes.avgKmPerDayEffective} km/day) ·{' '}
                    {lang === 'hi' ? 'अगली सर्विस' : 'Next due'}:{' '}
                    <strong className="font-mono">
                      {formatDateDisplay(autoSyncPreview.schedule.nextDueDate)}
                    </strong>
                    {autoSyncPreview.movedEarlier && autoSyncPreview.oldDue && (
                      <>
                        {' '}
                        ({lang === 'hi' ? 'पहले' : 'was'}{' '}
                        <span className="line-through font-mono">{formatDateDisplay(autoSyncPreview.oldDue)}</span>)
                      </>
                    )}
                  </div>
                </div>
              )}

              <label className="flex items-center gap-2.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={srEnabled}
                  onChange={(e) => {
                    const next = e.target.checked;
                    setSrEnabled(next);
                    if (next && existingReminder && (existingReminder.status === 'active' || existingReminder.status === 'snoozed') && meterNum > 0) {
                      setSrPurpose('other_work');
                    }
                  }}
                  className="w-4 h-4 accent-purple-700 rounded cursor-pointer"
                />
                <BellRing className="w-4 h-4 text-purple-700 dark:text-purple-400 shrink-0" />
                <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {t.serviceReminder.entryToggle}
                </span>
              </label>

              {srEnabled && (
                <div className="space-y-3 pt-1">
                  {/* Visit Purpose Toggle */}
                  <div className="space-y-1.5">
                    <span className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      {t.serviceReminder.visitPurpose}
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setFormTouched(true);
                          setSrPurpose('full_service');
                        }}
                        className={`h-10 px-3 rounded-lg border text-xs font-semibold cursor-pointer text-left sm:text-center transition-colors ${
                          srPurpose === 'full_service'
                            ? 'bg-purple-700 border-purple-700 text-white'
                            : 'bg-white dark:bg-[#0B0F19] border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {t.serviceReminder.purposeFullService}
                      </button>
                      <button
                        type="button"
                        disabled={!existingReminder}
                        onClick={() => {
                          setFormTouched(true);
                          setSrPurpose('other_work');
                        }}
                        className={`h-10 px-3 rounded-lg border text-xs font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed text-left sm:text-center transition-colors ${
                          srPurpose === 'other_work'
                            ? 'bg-purple-700 border-purple-700 text-white'
                            : 'bg-white dark:bg-[#0B0F19] border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {t.serviceReminder.purposeOtherWork}
                      </button>
                    </div>
                  </div>

                  {/* Odometer Anomaly Guardrail */}
                  {meterAnomaly && srPurpose === 'other_work' && existingReminder && (
                    <div className="rounded-lg bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-800 p-3 space-y-2 text-xs text-amber-900 dark:text-amber-200">
                      <div>
                        <strong>{t.serviceReminder.meterAnomalyWarning}</strong>{' '}
                        ({meterNum.toLocaleString('en-IN')} KM &lt; {existingReminder.latestOdometerKm.toLocaleString('en-IN')} KM)
                      </div>
                      <label className="flex items-center gap-2 cursor-pointer font-semibold">
                        <input
                          type="checkbox"
                          checked={srMeterResetConfirmed}
                          onChange={(e) => setSrMeterResetConfirmed(e.target.checked)}
                          className="w-4 h-4 accent-amber-600"
                        />
                        <span>{t.serviceReminder.confirmMeterReset}</span>
                      </label>
                    </div>
                  )}

                  {/* Inputs Grid */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                        {t.serviceReminder.avgUsage}
                      </label>
                      <div className="flex gap-1.5">
                        <input
                          type="number"
                          min={0}
                          max={srAvgUnit === 'day' ? 2000 : 60000}
                          step="any"
                          value={srAvgValue}
                          onChange={(e) => setSrAvgValue(e.target.value)}
                          placeholder={srAvgUnit === 'day' ? '35' : '1000'}
                          className={`${inputCls} font-mono`}
                        />
                        <select
                          value={srAvgUnit}
                          onChange={(e) => setSrAvgUnit(e.target.value as AvgInputUnit)}
                          className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F19] px-2 py-2 text-xs font-semibold text-slate-900 dark:text-slate-100 shrink-0"
                        >
                          <option value="day">{t.serviceReminder.perDay}</option>
                          <option value="month">{t.serviceReminder.perMonth}</option>
                        </select>
                      </div>
                    </div>
                    <Field label={t.serviceReminder.intervalKm}>
                      <input
                        type="number"
                        min={100}
                        max={500000}
                        value={srIntervalKm}
                        onChange={(e) => setSrIntervalKm(e.target.value)}
                        className={`${inputCls} font-mono`}
                      />
                    </Field>
                    <Field label={t.serviceReminder.intervalMonths}>
                      <input
                        type="number"
                        min={1}
                        max={120}
                        value={srIntervalMonths}
                        onChange={(e) => setSrIntervalMonths(e.target.value)}
                        className={`${inputCls} font-mono`}
                      />
                    </Field>
                    <Field label={t.serviceReminder.alertDaysBefore}>
                      <input
                        type="number"
                        min={1}
                        max={90}
                        value={srAlertDays}
                        onChange={(e) => setSrAlertDays(e.target.value)}
                        className={`${inputCls} font-mono`}
                      />
                    </Field>
                  </div>

                  {/* First-time setup / Full Service editable Last Service Date & KM */}
                  {(srPurpose === 'full_service' || !existingReminder) && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <Field label={t.serviceReminder.lastService + ' (' + t.common.date + ')'}>
                        <input
                          type="date"
                          value={srLastDate || entryDate}
                          onChange={(e) => setSrLastDate(e.target.value)}
                          className={inputCls}
                        />
                      </Field>
                      <Field label={t.serviceReminder.lastService + ' (KM)'}>
                        <input
                          type="number"
                          min={0}
                          value={srLastKm !== '' ? srLastKm : meterReading}
                          onChange={(e) => setSrLastKm(e.target.value)}
                          placeholder={meterReading || '0'}
                          className={`${inputCls} font-mono`}
                        />
                      </Field>
                    </div>
                  )}

                  <Field label={t.serviceReminder.serviceNotes}>
                    <input
                      type="text"
                      maxLength={500}
                      value={srNotes}
                      onChange={(e) => setSrNotes(e.target.value)}
                      placeholder={lang === 'hi' ? 'जैसे: 5W30 सिंथेटिक ऑयल, एयर फिल्टर...' : 'e.g. 5W30 synthetic oil, air filter...'}
                      className={inputCls}
                    />
                  </Field>

                  {/* Live Preview Card */}
                  {reminderPreview && (
                    <div className="rounded-xl bg-white dark:bg-[#0B0F19] border border-purple-200 dark:border-purple-800 p-3 space-y-1.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-purple-900 dark:text-purple-200">{t.serviceReminder.previewTitle}</span>
                        <span className="px-2 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 text-[10px] font-bold">
                          {reminderPreview.schedule.dueReason === 'km'
                            ? t.serviceReminder.dueByKm
                            : reminderPreview.schedule.dueReason === 'both'
                            ? t.serviceReminder.dueByBoth
                            : reminderPreview.schedule.dueReason === 'snoozed'
                            ? t.serviceReminder.dueBySnoozed
                            : t.serviceReminder.dueByTime}
                        </span>
                      </div>
                      {existingReminder && existingReminder.nextDueDate !== reminderPreview.schedule.nextDueDate && (
                        <div className="text-[11px] text-slate-600 dark:text-slate-300">
                          {t.serviceReminder.prevPredicted}:{' '}
                          <span className="font-mono line-through text-slate-400">{formatDateDisplay(existingReminder.nextDueDate)}</span>{' '}
                          → {t.serviceReminder.newPredicted}:{' '}
                          <strong className="font-mono text-purple-800 dark:text-purple-300">{formatDateDisplay(reminderPreview.schedule.nextDueDate)}</strong>
                        </div>
                      )}
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1 tabular-nums">
                        <div>
                          <span className="text-slate-500 block text-[10px]">{t.serviceReminder.nextDueDate}</span>
                          <strong className="font-mono text-blue-700 dark:text-blue-400">{formatDateDisplay(reminderPreview.schedule.effectiveDueDate)}</strong>
                        </div>
                        <div>
                          <span className="text-slate-500 block text-[10px]">{t.serviceReminder.nextDueKm}</span>
                          <strong className="font-mono">{reminderPreview.schedule.nextDueKm.toLocaleString('en-IN')} KM</strong>
                        </div>
                        <div>
                          <span className="text-slate-500 block text-[10px]">{t.serviceReminder.alertStartDate}</span>
                          <strong className="font-mono">{formatDateDisplay(reminderPreview.schedule.alertStartDate)}</strong>
                        </div>
                      </div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400 pt-0.5 tabular-nums">
                        {t.serviceReminder.remainingKm}: {reminderPreview.schedule.remainingKm.toLocaleString('en-IN')} KM ·{' '}
                        {t.serviceReminder.avgUsage}: {reminderPreview.avgRes.avgKmPerDayEffective} km/day ({reminderPreview.avgRes.avgSource})
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* SECTION 4 — Early Save Entry (Quick Save without billing/payment) */}
          <div className="rounded-xl bg-blue-50/70 dark:bg-blue-950/25 border border-blue-200 dark:border-blue-900/60 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <p className="text-xs text-blue-900 dark:text-blue-200">
              {lang === 'hi'
                ? 'पार्ट्स, लेबर या पेमेंट के बिना भी गाड़ी की एंट्री अभी सेव कर सकते हैं।'
                : 'Save this vehicle entry right now even before adding parts, labour, or payment.'}
            </p>
            <button
              type="submit"
              disabled={saving || uploadingPhoto || (Boolean(editTarget) && !canEdit)}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 h-11 rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-sm font-semibold cursor-pointer shadow-sm shrink-0 whitespace-nowrap"
            >
              <Check className="w-4 h-4" />
              {saving ? t.common.loading : editTarget ? t.entry.updateEntry : t.entry.saveEntry}
            </button>
          </div>

          {hideFinancials ? (
            <div className="rounded-xl bg-slate-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 px-4 py-3.5 text-xs text-slate-600 dark:text-slate-400">
              {lang === 'hi'
                ? 'बिल, पार्ट्स रेट और पेमेंट की जानकारी Admin के नियंत्रण में सुरक्षित है। आप गाड़ी की जानकारी, स्टेटस और फोटो सुरक्षित रूप से अपडेट कर सकते हैं।'
                : 'Billing, rates, and payment details are restricted to Admin and preserved safely. You can update vehicle details, status, and photos.'}
            </div>
          ) : (
          <>
          {/* SECTION 5 — Parts, Labour & Payment */}
          <div className="rounded-xl bg-slate-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 p-3.5 sm:p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-blue-700 dark:text-blue-400">
                {lang === 'hi' ? `2. ${t.entry.partsLabour}` : `2. ${t.entry.partsLabour}`}
              </span>
              {lineItems.length > 0 && (
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                  {lineItems.length} {lang === 'hi' ? 'आइटम' : lineItems.length === 1 ? 'item' : 'items'}
                </span>
              )}
            </div>

            {lineItems.length > 0 ? (
              <div className="space-y-2">
                {lineItems.map((it) => (
                  <div key={it.id} className="grid grid-cols-12 gap-2 items-center">
                    <input
                      type="text"
                      value={it.description}
                      onChange={(e) => updateLineItem(it.id, { description: e.target.value })}
                      placeholder={lang === 'hi' ? 'नाम / विवरण' : 'Description'}
                      className="col-span-12 sm:col-span-4 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#131A26] px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100"
                    />
                    <select
                      value={it.category}
                      onChange={(e) => updateLineItem(it.id, { category: e.target.value as PartCategory })}
                      className="col-span-4 sm:col-span-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#131A26] px-2 py-2 text-xs text-slate-900 dark:text-slate-100"
                    >
                      <option value="Part">Part</option>
                      <option value="Oil">Oil</option>
                      <option value="Labour">Labour</option>
                      <option value="Other">Other</option>
                    </select>
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={it.qty}
                      onChange={(e) => updateLineItem(it.id, { qty: e.target.value === '' ? 0 : Number(e.target.value) })}
                      placeholder="Qty"
                      className="col-span-3 sm:col-span-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#131A26] px-2 py-2 text-xs font-mono text-right text-slate-900 dark:text-slate-100"
                    />
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={it.rate === 0 ? '' : it.rate}
                      onChange={(e) =>
                        updateLineItem(it.id, { rate: e.target.value === '' ? 0 : Number(e.target.value) })
                      }
                      placeholder={lang === 'hi' ? 'कीमत' : 'Amount'}
                      className="col-span-4 sm:col-span-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#131A26] px-2 py-2 text-xs font-mono text-right text-slate-900 dark:text-slate-100"
                    />
                    <div className="col-span-1 flex items-center justify-end gap-1 sm:col-span-2">
                      <span className="hidden sm:inline font-mono text-xs font-semibold tabular-nums">{formatINR(it.amount)}</span>
                      <button
                        type="button"
                        onClick={() => {
                          setFormTouched(true);
                          setLineItems((prev) => prev.filter((x) => x.id !== it.id));
                        }}
                        className="p-1.5 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/40 rounded cursor-pointer"
                        aria-label={t.common.delete}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field label={t.entry.partsTotal}>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={partsTotalManual}
                    onChange={(e) => setPartsTotalManual(e.target.value)}
                    placeholder={lang === 'hi' ? 'रकम लिखें' : 'Enter amount'}
                    className={`${inputCls} font-mono tabular-nums`}
                  />
                </Field>
                <Field label={t.entry.labourTotal}>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={labourTotalManual}
                    onChange={(e) => setLabourTotalManual(e.target.value)}
                    placeholder={lang === 'hi' ? 'रकम लिखें' : 'Enter amount'}
                    className={`${inputCls} font-mono tabular-nums`}
                  />
                </Field>
              </div>
            )}

            {/* Action buttons BELOW items list: responsive grid so Scan Barcode NEVER truncates on 360px mobile */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-2 border-t border-slate-200/80 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setScannerOpen(true)}
                className="col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-1.5 px-3 h-10 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                <ScanBarcode className="w-4 h-4 shrink-0" />
                <span>{lang === 'hi' ? 'स्कैन बारकोड' : 'Scan Barcode'}</span>
              </button>
              <button
                type="button"
                onClick={() => addEmptyLineItem('Part')}
                className="inline-flex items-center justify-center gap-1.5 px-3 h-10 rounded-lg border border-blue-200 dark:border-blue-800 bg-white dark:bg-[#131A26] hover:bg-blue-50 dark:hover:bg-blue-950/30 text-blue-700 dark:text-blue-300 text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span>{lang === 'hi' ? '+ पार्ट' : 'Part'}</span>
              </button>
              <button
                type="button"
                onClick={() => addEmptyLineItem('Labour')}
                className="inline-flex items-center justify-center gap-1.5 px-3 h-10 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-white dark:bg-[#131A26] hover:bg-emerald-50 dark:hover:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span>{lang === 'hi' ? '+ लेबर' : 'Labour'}</span>
              </button>
            </div>
          </div>

          {/* SECTION 6 — Multiple Advance Payments */}
          <div className="rounded-xl bg-amber-50/40 dark:bg-amber-950/15 border border-amber-200 dark:border-amber-900/60 p-3.5 sm:p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Wallet className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
                <span className="text-xs font-bold uppercase tracking-wider text-amber-900 dark:text-amber-300">
                  {lang === 'hi' ? '3. एडवांस पेमेंट (Advance Payments)' : '3. Advance Payments'}
                </span>
              </div>
              <button
                type="button"
                onClick={openAddAdvanceModal}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 h-10 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold cursor-pointer shadow-sm"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span>{lang === 'hi' ? 'एडवांस पेमेंट जोड़ें' : 'Add Advance Payment'}</span>
              </button>
            </div>

            {advancePayments.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {lang === 'hi' ? 'अभी कोई एडवांस पेमेंट नहीं जोड़ा गया है।' : 'No advance payments added yet.'}
              </p>
            ) : (
              <div className="divide-y divide-amber-200/70 dark:divide-amber-900/40 rounded-lg border border-amber-200 dark:border-amber-900/50 bg-white dark:bg-[#0B0F19] overflow-hidden">
                {advancePayments.map((adv) => (
                  <div key={adv.id} className="px-3 py-2.5 flex items-center justify-between gap-2.5">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {formatDateDisplay(adv.date)} · {paymentModeLabels[adv.paymentMode]?.[lang] || adv.paymentMode}
                      </div>
                      {(adv.referenceNumber || adv.notes) && (
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {adv.referenceNumber ? `Ref: ${adv.referenceNumber}` : ''}
                          {adv.referenceNumber && adv.notes ? ' · ' : ''}
                          {adv.notes || ''}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="text-xs sm:text-sm font-bold font-mono tabular-nums text-amber-700 dark:text-amber-300 mr-1">
                        {formatINR(adv.amount)}
                      </span>
                      <button
                        type="button"
                        onClick={() => openEditAdvanceModal(adv)}
                        className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        aria-label={t.common.edit}
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteAdvanceTarget(adv)}
                        className="p-1.5 rounded-md text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                        aria-label={t.common.delete}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="flex items-center justify-between pt-1.5 border-t border-amber-200/80 dark:border-amber-900/50 text-xs font-bold">
              <span className="text-amber-900 dark:text-amber-200">
                {lang === 'hi' ? 'कुल एडवांस प्राप्त (Total Advance Received)' : 'Total Advance Received'}
              </span>
              <span className="font-mono text-sm tabular-nums text-amber-800 dark:text-amber-300">
                {formatINR(totalAdvance)}
              </span>
            </div>
          </div>

          {/* SECTION 7 — Other Charges, Discount & Final Payment */}
          <div className="space-y-3.5">
            <div className="flex items-center gap-2 pb-1.5 border-b border-slate-100 dark:border-slate-800/80">
              <span className="text-xs font-bold uppercase tracking-wider text-blue-700 dark:text-blue-400">
                {lang === 'hi' ? '4. अन्य शुल्क, छूट और फाइनल पेमेंट' : '4. Other Charges, Discount & Final Payment'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {/* 1. Other Charges */}
              <Field label={t.entry.otherCharges}>
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={otherCharges}
                  onChange={(e) => setOtherCharges(e.target.value)}
                  placeholder="0"
                  className={`${inputCls} font-mono tabular-nums`}
                />
              </Field>
              {/* 2. Discount */}
              <Field label={t.entry.discount}>
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={discount}
                  onChange={(e) => setDiscount(e.target.value)}
                  placeholder="0"
                  className={`${inputCls} font-mono tabular-nums`}
                />
              </Field>
              {/* 3. Total Bill Amount */}
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 px-3 py-2 flex flex-col justify-center">
                <div className="text-[11px] text-slate-500">
                  {billType === 'GST' ? `${t.entry.billAmount} (incl. GST)` : t.entry.billAmount}
                </div>
                <div className="text-base font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">{formatINR(billAmount)}</div>
              </div>
              {/* 4. Total Advance Received */}
              <div className="rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 px-3 py-2 flex flex-col justify-center">
                <div className="text-[11px] text-amber-800 dark:text-amber-300">
                  {lang === 'hi' ? 'कुल एडवांस प्राप्त' : 'Total Advance Received'}
                </div>
                <div className="text-base font-bold font-mono tabular-nums text-amber-700 dark:text-amber-300">{formatINR(totalAdvance)}</div>
              </div>
              {/* 5. Balance Before Final Payment */}
              <div className="rounded-lg border border-blue-200 dark:border-blue-900/60 bg-blue-50/60 dark:bg-blue-950/25 px-3 py-2 flex flex-col justify-center">
                <div className="text-[11px] text-blue-800 dark:text-blue-300">
                  {lang === 'hi' ? 'फाइनल पेमेंट से पहले शेष' : 'Balance Before Final Payment'}
                </div>
                <div className="text-base font-bold font-mono tabular-nums text-blue-700 dark:text-blue-300">{formatINR(balanceBeforeFinal)}</div>
              </div>
              {/* 6. Paid Amount (Jama / Final Payment) — strictly separate from advances */}
              <Field label={lang === 'hi' ? 'जमा / फाइनल पेमेंट (Paid Amount)' : 'Paid Amount (Final Payment)'}>
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={jamaAmount}
                  onChange={(e) => setJamaAmount(e.target.value)}
                  placeholder="0"
                  className={`${inputCls} font-mono tabular-nums`}
                />
                {editTarget && (
                  <div className="mt-1 text-[10px] leading-tight text-slate-500 dark:text-slate-400 tabular-nums">
                    {editFinalDelta > 0 ? (
                      <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                        {lang === 'hi'
                          ? `+ ${formatINR(editFinalDelta)} नया फाइनल पेमेंट सेव होगा (पहले: ${formatINR(prevEditFinalPaid)})`
                          : `+ ${formatINR(editFinalDelta)} new final payment will be saved (prev: ${formatINR(prevEditFinalPaid)})`}
                      </span>
                    ) : (
                      <span>
                        {lang === 'hi'
                          ? `पहले फाइनल जमा: ${formatINR(prevEditFinalPaid)}`
                          : `Previous final paid: ${formatINR(prevEditFinalPaid)}`}
                      </span>
                    )}
                  </div>
                )}
              </Field>
              {/* 7. Payment Date */}
              <Field label={t.entry.jamaDate}>
                <input type="date" value={jamaDate} onChange={(e) => setJamaDate(e.target.value)} className={inputCls} />
              </Field>
              {/* 8. Due Amount */}
              <div className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 px-3 py-2 flex flex-col justify-center">
                <div className="text-[11px] text-red-700 dark:text-red-400">{t.entry.dueAmount}</div>
                <div className="text-base font-bold font-mono tabular-nums text-red-600 dark:text-red-400">{formatINR(dueAmount)}</div>
              </div>
              {/* 9. Payment Mode */}
              <Field label={t.entry.paymentMode}>
                <select value={paymentMode} onChange={(e) => setPaymentMode(e.target.value as PaymentMode)} className={inputCls}>
                  {(['Cash', 'UPI', 'Bank', 'Card', 'Other'] as PaymentMode[]).map((m) => (
                    <option key={m} value={m}>{paymentModeLabels[m][lang]}</option>
                  ))}
                </select>
              </Field>
              {/* 10. UTR / Ref Number */}
              {(!editTarget || editFinalDelta > 0) && (
                <Field label={t.entry.referenceNumber} optional lang={lang}>
                  <input
                    type="text"
                    value={paymentRef}
                    onChange={(e) => setPaymentRef(e.target.value)}
                    placeholder="UTR / UPI Ref"
                    className={`${inputCls} font-mono`}
                  />
                </Field>
              )}
            </div>

            {billType === 'GST' && (
              <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-slate-600 dark:text-slate-300 font-mono tabular-nums px-1">
                <span>{t.entry.taxableAmount}: {formatINR(totals.taxableAmount)}</span>
                {gstMode === 'IGST' ? (
                  <span>IGST ({gstRateNum}%): {formatINR(totals.igst)}</span>
                ) : (
                  <>
                    <span>CGST ({(gstRateNum / 2).toFixed(1).replace(/\.0$/, '')}%): {formatINR(totals.cgst)}</span>
                    <span>SGST ({(gstRateNum / 2).toFixed(1).replace(/\.0$/, '')}%): {formatINR(totals.sgst)}</span>
                  </>
                )}
                <span className="font-semibold text-blue-700 dark:text-blue-400">
                  {t.entry.totalGst}: {formatINR(totals.totalGst)}
                </span>
              </div>
            )}

            {/* Billing Summary Card */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/50 p-3.5 sm:p-4 space-y-2 text-xs">
              <div className="font-bold text-slate-800 dark:text-slate-200 pb-1 border-b border-slate-200 dark:border-slate-800">
                {lang === 'hi' ? 'बिलिंग सारांश (Billing Summary)' : 'Billing Summary'}
              </div>
              <div className="flex justify-between gap-2 tabular-nums">
                <span className="text-slate-600 dark:text-slate-400">{lang === 'hi' ? 'कुल बिल राशि' : 'Total Bill Amount'}</span>
                <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">{formatINR(billAmount)}</span>
              </div>
              <div className="flex justify-between gap-2 tabular-nums">
                <span className="text-amber-800 dark:text-amber-300">{lang === 'hi' ? 'घटाएं: एडवांस प्राप्त' : 'Less: Advance Received'}</span>
                <span className="font-mono font-semibold text-amber-700 dark:text-amber-300">- {formatINR(totalAdvance)}</span>
              </div>
              <div className="flex justify-between gap-2 tabular-nums">
                <span className="text-slate-600 dark:text-slate-400">{lang === 'hi' ? 'फाइनल पेमेंट से पहले शेष' : 'Balance Before Final Payment'}</span>
                <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">{formatINR(balanceBeforeFinal)}</span>
              </div>
              <div className="flex justify-between gap-2 tabular-nums">
                <span className="text-emerald-700 dark:text-emerald-400">{lang === 'hi' ? 'फाइनल पेमेंट (जमा)' : 'Final Paid Amount'}</span>
                <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">- {formatINR(finalPaidNum)}</span>
              </div>
              <div className="flex justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800 text-sm font-bold tabular-nums">
                <span className={dueAmount > 0 ? 'text-red-700 dark:text-red-400' : 'text-emerald-700 dark:text-emerald-400'}>
                  {lang === 'hi' ? 'शेष बकाया राशि' : 'Remaining Due'}
                </span>
                <span className={`font-mono ${dueAmount > 0 ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                  {formatINR(dueAmount)}
                </span>
              </div>
            </div>

            {excessAmount > 0 && (
              <div className="rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-3.5 py-2.5 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold">
                    {lang === 'hi'
                      ? `अतिरिक्त / एडवांस क्रेडिट: ${formatINR(excessAmount)}`
                      : `Excess / Advance Credit: ${formatINR(excessAmount)}`}
                  </div>
                  <div className="mt-0.5 opacity-90">
                    {lang === 'hi'
                      ? 'कुल प्राप्त राशि (एडवांस + फाइनल) अभी बिल राशि से अधिक है। बकाया ₹0 रहेगा और अतिरिक्त राशि सुरक्षित क्रेडिट मानी जाएगी।'
                      : 'Total received (Advance + Final) exceeds the current bill amount. Due stays ₹0 and the excess is shown as advance credit.'}
                  </div>
                </div>
              </div>
            )}
          </div>
          </>
          )}

          {/* SECTION 8 — Bill Book Photo (Single Upload Button) */}
          <div className="rounded-xl bg-slate-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 p-3.5 sm:p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                {lang === 'hi' ? 'बिल बुक की फोटो (Bill Book Photo)' : 'Bill Book Photo'}
              </span>
              <button
                type="button"
                disabled={uploadingPhoto}
                onClick={() => setPhotoMenuKind('bill')}
                className="inline-flex items-center justify-center gap-2 px-4 h-10 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#131A26] hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-200 disabled:opacity-60 cursor-pointer"
              >
                <Upload className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                {uploadingPhoto
                  ? t.common.loading
                  : lang === 'hi'
                  ? 'बिल बुक फोटो अपलोड करें'
                  : 'Upload Bill Book Photo'}
              </button>
            </div>
            {billPhotos.length > 0 && (
              <div className="grid grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5">
                {billPhotos.map((ph) => (
                  <div key={ph.id} className="relative rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                    <img src={ph.thumbDataUrl} alt={ph.label} referrerPolicy="no-referrer" className="w-full h-16 object-cover" />
                    {ph.compressedSizeKB ? (
                      <div className="px-1.5 py-0.5 text-[10px] font-mono text-slate-600 dark:text-slate-400 truncate">
                        {ph.compressedSizeKB}KB
                      </div>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => {
                        setFormTouched(true);
                        setPhotos((prev) => prev.filter((x) => x.id !== ph.id));
                      }}
                      className="absolute top-1 right-1 p-0.5 rounded bg-black/70 text-white cursor-pointer"
                      aria-label={t.common.delete}
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* SECTION 9 — Delivery & Remarks */}
          <div className="space-y-3.5">
            <Field label={t.entry.deliveryDate} optional lang={lang}>
              <input
                type="date"
                value={deliveryDate}
                onChange={(e) => {
                  const nextDate = e.target.value;
                  setDeliveryDate(nextDate);
                  if (nextDate.trim()) {
                    setStatus('Delivered');
                  }
                }}
                className={inputCls}
              />
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                {lang === 'hi'
                  ? 'डिलीवरी तारीख चुनते ही गाड़ी की स्थिति अपने-आप "डिलीवर हो चुकी" हो जाएगी।'
                  : 'Selecting a delivery date automatically sets status to "Delivered".'}
              </p>
            </Field>
            <Field label={t.entry.remarks} optional lang={lang}>
              <textarea
                rows={3}
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder={lang === 'hi' ? 'अतिरिक्त नोट्स या टिप्पणी...' : 'Additional notes or remarks...'}
                className={inputCls}
              />
            </Field>
          </div>

          {/* Fixed End-of-Form Save & Cancel Action Bar */}
          <div className="pt-4 mt-2 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={handleCloseForm}
              className="px-4 py-2.5 h-11 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F19] hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-medium text-slate-700 dark:text-slate-300 cursor-pointer whitespace-nowrap"
            >
              {t.common.cancel}
            </button>
            <button
              type="submit"
              disabled={saving || uploadingPhoto || (Boolean(editTarget) && !canEdit)}
              className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-6 py-2.5 h-11 rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-sm font-semibold cursor-pointer shadow-sm whitespace-nowrap"
            >
              <Check className="w-4 h-4" />
              {saving ? t.common.loading : editTarget ? t.entry.updateEntry : t.entry.saveEntry}
            </button>
          </div>
        </form>
      )}

      {!showForm && (
        <>
      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800/80 rounded-lg overflow-x-auto">
          {['ALL', 'Pending', 'In Repair', 'Ready', 'Delivered'].map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors cursor-pointer ${
                statusFilter === st
                  ? 'bg-white dark:bg-[#131A26] text-slate-900 dark:text-slate-100'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {st === 'ALL' ? t.common.all : statusLabels[st][lang]}
            </button>
          ))}
        </div>
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="h-9 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131A26] px-3 text-xs font-medium text-slate-700 dark:text-slate-300"
        >
          <option value="ALL">{lang === 'hi' ? 'सभी ग्राहक' : 'All Customers'}</option>
          <option value="General">General</option>
          <option value="CarBazar">{lang === 'hi' ? 'डीलर खाता' : 'Dealer Account'}</option>
        </select>

        <EntrySortSelect
          lang={lang}
          value={sortKey}
          onChange={(next) => {
            setSortKey(next);
            saveSortKey('entry_list', next);
          }}
          includeDelivery
        />
      </div>

      {/* Entries Table */}
      <div className="rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 overflow-hidden">
        {filteredList.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
            {t.dashboard.noEntriesYet}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 text-left text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Bill #</th>
                  <th className="py-3 px-4">{t.common.date}</th>
                  <th className="py-3 px-4">{lang === 'hi' ? 'गाड़ी' : 'Vehicle'}</th>
                  <th className="py-3 px-4">{lang === 'hi' ? 'ग्राहक / टाइप' : 'Customer / Type'}</th>
                  <th className="py-3 px-4">{t.common.status}</th>
                  <th className="py-3 px-4 text-right">{lang === 'hi' ? 'बिल' : 'Bill'}</th>
                  <th className="py-3 px-4 text-right">{lang === 'hi' ? 'जमा' : 'Paid'}</th>
                  <th className="py-3 px-4 text-right">{lang === 'hi' ? 'बकाया' : 'Due'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {filteredList.map((e) => (
                  <tr
                    key={e.id}
                    onClick={() => onSelectEntry(e)}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer transition-colors"
                  >
                    <td className="py-3 px-4 font-mono tabular-nums font-semibold text-blue-700 dark:text-blue-400">
                      #{e.billNumber}
                      {e.billType === 'GST' ? (
                        <span className="ml-1 text-[10px] font-sans font-semibold text-slate-500 dark:text-slate-400">GST</span>
                      ) : null}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-400 tabular-nums whitespace-nowrap">
                      {formatDateDisplay(e.entryDate)}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">{e.registrationNumber}</div>
                      <div className="text-xs font-semibold sm:font-bold text-[#D35F5F] dark:text-[#E57373]">{e.vehicleName}</div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900 dark:text-slate-100">{e.ownerName}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {e.customerType === 'CarBazar'
                          ? e.carBazarName || (lang === 'hi' ? 'डीलर खाता' : 'Dealer Account')
                          : 'General'}
                        {e.contactNumber ? ` · ${e.contactNumber}` : ''}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {statusLabels[e.status][lang]}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">{formatINR(e.billAmount)}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">{formatINR(e.totalPaid)}</td>
                    <td className={`py-3 px-4 text-right font-mono tabular-nums font-semibold ${e.dueAmount > 0 ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                      {formatINR(e.dueAmount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {hasMoreEntries && onLoadMoreEntries && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-blue-50/80 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 px-4 py-3 text-xs">
          <span className="text-blue-900 dark:text-blue-200 font-medium">
            {lang === 'hi'
              ? `अभी ${entries.length} एंट्री लोड हैं — और पुरानी एंट्री उपलब्ध हैं।`
              : `${entries.length} entries loaded — older entries are available on the server.`}
          </span>
          <button
            type="button"
            disabled={loadingMoreEntries}
            onClick={onLoadMoreEntries}
            className="h-9 px-4 rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white font-semibold cursor-pointer"
          >
            {loadingMoreEntries
              ? lang === 'hi'
                ? 'लोड हो रहा है...'
                : 'Loading...'
              : lang === 'hi'
              ? 'और पुरानी एंट्री लोड करें (+300)'
              : 'Load Older Entries (+300)'}
          </button>
        </div>
      )}
        </>
      )}

      <BarcodeScannerModal
        open={scannerOpen}
        lang={lang}
        onScan={handleBarcodeScanned}
        onClose={() => setScannerOpen(false)}
      />

      {/* Single-Button Photo Source Picker Modal / Bottom Sheet */}
      {photoMenuKind && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4"
          onClick={() => setPhotoMenuKind(null)}
        >
          <div
            className="w-full max-w-sm rounded-t-2xl sm:rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 p-4 space-y-3 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
              <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {photoMenuKind === 'vehicle'
                  ? lang === 'hi'
                    ? 'गाड़ी फोटो चुनें'
                    : 'Upload Vehicle Photo'
                  : lang === 'hi'
                  ? 'बिल बुक फोटो चुनें'
                  : 'Upload Bill Book Photo'}
              </h4>
              <button
                type="button"
                onClick={() => setPhotoMenuKind(null)}
                className="p-1 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                aria-label={t.common.close}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  const kind = photoMenuKind;
                  setPhotoMenuKind(null);
                  if (kind === 'vehicle') vehicleCamRef.current?.click();
                  else billCamRef.current?.click();
                }}
                className="w-full flex items-center justify-center gap-2.5 h-12 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold cursor-pointer"
              >
                <Camera className="w-4 h-4" />
                <span>{t.entry.takePhoto}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const kind = photoMenuKind;
                  setPhotoMenuKind(null);
                  if (kind === 'vehicle') vehicleGalRef.current?.click();
                  else billGalRef.current?.click();
                }}
                className="w-full flex items-center justify-center gap-2.5 h-12 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F19] hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 text-sm font-semibold cursor-pointer"
              >
                <ImagePlus className="w-4 h-4" />
                <span>{t.entry.chooseGallery}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Advance Payment Modal */}
      {advanceModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 p-0 sm:p-4 overflow-y-auto"
          onClick={() => setAdvanceModalOpen(false)}
        >
          <div
            className="w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-t-2xl sm:rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 p-5 pb-safe sm:pb-5 space-y-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-800">
              <h4 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {editingAdvanceId
                  ? lang === 'hi'
                    ? 'एडवांस पेमेंट बदलें'
                    : 'Edit Advance Payment'
                  : lang === 'hi'
                  ? 'एडवांस पेमेंट जोड़ें'
                  : 'Add Advance Payment'}
              </h4>
              <button
                type="button"
                onClick={() => setAdvanceModalOpen(false)}
                className="p-1 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                aria-label={t.common.close}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {advError && (
              <div className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-3 py-2 text-xs font-medium text-red-700 dark:text-red-300">
                {advError}
              </div>
            )}

            <FormLegend lang={lang} />

            <div className="space-y-3">
              <Field label={lang === 'hi' ? 'एडवांस पेमेंट तारीख' : 'Advance Payment Date'} required>
                <input
                  type="date"
                  value={advDate}
                  onChange={(e) => setAdvDate(e.target.value)}
                  className={inputCls}
                />
              </Field>
              <Field label={lang === 'hi' ? 'एडवांस राशि (₹)' : 'Advance Amount (₹)'} required>
                <input
                  type="number"
                  min={1}
                  step="any"
                  value={advAmount}
                  onChange={(e) => setAdvAmount(e.target.value)}
                  placeholder="e.g. 2000"
                  className={`${inputCls} font-mono tabular-nums`}
                  autoFocus
                />
              </Field>
              <Field label={t.entry.paymentMode}>
                <select
                  value={advMode}
                  onChange={(e) => setAdvMode(e.target.value as PaymentMode)}
                  className={inputCls}
                >
                  {(['Cash', 'UPI', 'Bank', 'Card', 'Other'] as PaymentMode[]).map((m) => (
                    <option key={m} value={m}>{paymentModeLabels[m][lang]}</option>
                  ))}
                </select>
              </Field>
              <Field label={lang === 'hi' ? 'UTR / रेफरेंस नंबर' : 'UTR / Reference Number'} optional lang={lang}>
                <input
                  type="text"
                  value={advRef}
                  onChange={(e) => setAdvRef(e.target.value)}
                  placeholder="UTR / UPI Ref"
                  className={`${inputCls} font-mono`}
                />
              </Field>
              <Field label={lang === 'hi' ? 'नोट्स' : 'Notes'} optional lang={lang}>
                <textarea
                  rows={2}
                  value={advNotes}
                  onChange={(e) => setAdvNotes(e.target.value)}
                  placeholder={lang === 'hi' ? 'जैसे: पार्ट्स बुकिंग एडवांस...' : 'e.g. Booking advance for parts...'}
                  className={inputCls}
                />
              </Field>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setAdvanceModalOpen(false)}
                className="px-4 h-10 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F19] text-sm font-medium text-slate-700 dark:text-slate-300 cursor-pointer"
              >
                {t.common.cancel}
              </button>
              <button
                type="button"
                onClick={handleSaveAdvance}
                className="px-5 h-10 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-sm font-semibold cursor-pointer"
              >
                {lang === 'hi' ? 'एडवांस सेव करें' : 'Save Advance'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Advance Confirmation Modal */}
      <ConfirmModal
        open={Boolean(deleteAdvanceTarget)}
        title={lang === 'hi' ? 'एडवांस पेमेंट हटाएं?' : 'Delete Advance Payment?'}
        message={
          deleteAdvanceTarget
            ? lang === 'hi'
              ? `क्या आप ${formatDateDisplay(deleteAdvanceTarget.date)} का ${formatINR(deleteAdvanceTarget.amount)} (${paymentModeLabels[deleteAdvanceTarget.paymentMode]?.[lang] || deleteAdvanceTarget.paymentMode}) एडवांस पेमेंट हटाना चाहते हैं? एंट्री सेव करने पर यह लेजर से रिवर्स हो जाएगा।`
              : `Remove the ${formatINR(deleteAdvanceTarget.amount)} advance from ${formatDateDisplay(deleteAdvanceTarget.date)} (${paymentModeLabels[deleteAdvanceTarget.paymentMode]?.[lang] || deleteAdvanceTarget.paymentMode})? It will be reversed in the payment ledger once you save this entry.`
            : ''
        }
        confirmLabel={t.common.delete}
        cancelLabel={t.common.cancel}
        danger
        onConfirm={handleConfirmDeleteAdvance}
        onCancel={() => setDeleteAdvanceTarget(null)}
      />
    </div>
  );
};

const inputCls =
  'w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F19] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600';

const inputErrCls =
  'w-full rounded-lg border-2 border-red-500 dark:border-red-500 bg-red-50/40 dark:bg-red-950/20 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-red-500';

const Field: React.FC<{
  label: string;
  required?: boolean;
  optional?: boolean;
  lang?: Language;
  fieldName?: string;
  error?: string;
  children: React.ReactNode;
}> = ({ label, required, optional, lang = 'en', fieldName, error, children }) => (
  <div data-field={fieldName}>
    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
      {optional ? stripOptionalSuffix(label) : label}
      {required && <RequiredMark />}
      {!required && optional && <OptionalTag lang={lang} />}
    </label>
    {children}
    {error && (
      <p className="mt-1 text-[11px] font-medium text-red-600 dark:text-red-400">
        {error}
      </p>
    )}
  </div>
);

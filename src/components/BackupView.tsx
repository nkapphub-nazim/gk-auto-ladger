import React, { useEffect, useRef, useState } from 'react';
import {
  CloudUpload,
  Download,
  FileSpreadsheet,
  FolderSync,
  HardDriveDownload,
  RefreshCw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  BackupRecord,
  CarBazarAccount,
  GarageProfile,
  Language,
  PaymentTransaction,
  SparePartItem,
  VehicleEntry,
} from '../types/garage';
import { getStrings, todayISO } from '../lib/i18n';
import { connectGoogleDrive, getDriveAccessToken } from '../lib/firebase';
import {
  deleteDriveFile,
  downloadDriveFileText,
  getGarageDriveFolders,
  listDriveBackups,
  uploadBlobToDrive,
  type DriveFileInfo,
} from '../lib/driveService';
import { buildWorkbookBlob, exportWorkbookExcel } from '../lib/exportService';
import { restoreFromSnapshot, saveBackupMetadata, updateGarageProfile } from '../lib/garageStore';
import { ConfirmModal } from './ConfirmModal';

interface BackupViewProps {
  lang: Language;
  uid: string;
  profile: GarageProfile;
  entries: VehicleEntry[];
  payments: PaymentTransaction[];
  carBazars: CarBazarAccount[];
  parts: SparePartItem[];
  backups: BackupRecord[];
  canBackup?: boolean;
  canRestore?: boolean;
  canDeleteDriveFile?: boolean;
  canExport?: boolean;
  canDelete?: boolean;
  needsEmailVerification?: boolean;
  onResendVerification?: () => Promise<void> | void;
  onRequestAdminUnlock?: () => void;
  onClose?: () => void;
  onToast: (msg: string) => void;
  hasMoreBackups?: boolean;
  loadingMoreBackups?: boolean;
  onLoadMoreBackups?: () => void;
}

export const BackupView: React.FC<BackupViewProps> = ({
  lang,
  uid,
  profile,
  entries,
  payments,
  carBazars,
  parts,
  backups,
  canBackup = true,
  canRestore,
  canDeleteDriveFile,
  canExport = true,
  canDelete = true,
  needsEmailVerification = false,
  onResendVerification,
  onRequestAdminUnlock,
  onClose,
  onToast,
  hasMoreBackups = false,
  loadingMoreBackups = false,
  onLoadMoreBackups,
}) => {
  const allowRestore = (canRestore ?? canDelete) && !needsEmailVerification;
  const allowDeleteFile = canDeleteDriveFile ?? canDelete;
  const t = getStrings(lang);
  const [driveConnected, setDriveConnected] = useState(!!getDriveAccessToken());
  const [driveFiles, setDriveFiles] = useState<DriveFileInfo[]>([]);
  const [busy, setBusy] = useState(false);
  const [deleteFileTarget, setDeleteFileTarget] = useState<DriveFileInfo | null>(null);
  const [storageInfo, setStorageInfo] = useState<{ usedMB: number; quotaMB: number; pct: number } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (navigator.storage && typeof navigator.storage.estimate === 'function') {
      navigator.storage
        .estimate()
        .then((est) => {
          if (est.quota && est.quota > 0) {
            const used = est.usage || 0;
            setStorageInfo({
              usedMB: Math.round((used / (1024 * 1024)) * 10) / 10,
              quotaMB: Math.round(est.quota / (1024 * 1024)),
              pct: Math.round((used / est.quota) * 100),
            });
          }
        })
        .catch(() => undefined);
    }
  }, []);

  const photoStats = entries.reduce(
    (acc, e) => {
      const list = e.photos || [];
      acc.count += list.length;
      acc.kb += list.reduce((s, p) => s + (p.compressedSizeKB || 0), 0);
      return acc;
    },
    { count: 0, kb: 0 }
  );

  const loadDriveList = async () => {
    try {
      const folders = await getGarageDriveFolders(false);
      const list = await listDriveBackups(folders.backupsId, false);
      setDriveFiles(list);
      setDriveConnected(true);
    } catch {
      setDriveConnected(false);
    }
  };

  useEffect(() => {
    if (getDriveAccessToken()) {
      loadDriveList();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleConnectDrive = async () => {
    setBusy(true);
    try {
      await connectGoogleDrive();
      setDriveConnected(true);
      await loadDriveList();
      onToast(lang === 'hi' ? 'Google Drive सफलतापूर्वक जुड़ गया!' : 'Google Drive connected!');
    } catch (err) {
      onToast((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const buildSnapshotPayload = () => ({
    app: 'GK Auto Ledger',
    version: 1,
    exportedAt: new Date().toISOString(),
    garageName: profile.garageName,
    entries,
    payments,
    carBazars,
    partsCatalog: parts,
  });

  const buildExcelSheets = () => [
    {
      name: 'Vehicle Entries',
      rows: entries.map((e) => ({
        Year: e.year,
        Date: e.entryDate,
        BillNo: e.billNumber,
        RegNo: e.registrationNumber,
        Vehicle: e.vehicleName,
        Company: e.vehicleCompany,
        CustomerType: e.customerType === 'CarBazar' ? 'Dealer Account' : e.customerType,
        DealerAccount: e.carBazarName,
        Owner: e.ownerName,
        Phone: e.contactNumber,
        Work: e.workDetails,
        BillAmount: e.billAmount,
        Paid: e.totalPaid,
        Due: e.dueAmount,
        Status: e.status,
        Deleted: e.isDeleted ? 'Yes' : 'No',
      })),
    },
    {
      name: 'Payments',
      rows: payments.map((p) => ({
        Date: p.paymentDate,
        TxnId: p.transactionId,
        BillNo: p.billNumber,
        RegNo: p.registrationNumber,
        CustomerType: p.customerType === 'CarBazar' ? 'Dealer Account' : p.customerType,
        DealerAccount: p.carBazarName,
        Owner: p.ownerName,
        Amount: p.amount,
        Mode: p.paymentMode,
        Reversed: p.isReversed ? 'Yes' : 'No',
        Notes: p.notes,
      })),
    },
    {
      name: 'Dealer Accounts',
      rows: carBazars.map((c) => ({
        Name: c.name,
        Owner: c.ownerName,
        Phone: c.contactNumber,
        Address: c.address,
        OpeningBalance: c.openingBalance,
      })),
    },
  ];

  const handleBackupToDrive = async () => {
    setBusy(true);
    try {
      const folders = await getGarageDriveFolders(true);
      const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
      const jsonString = JSON.stringify(buildSnapshotPayload(), null, 2);
      const jsonBlob = new Blob([jsonString], { type: 'application/json' });
      const jsonName = `GK_Garage_Backup_${stamp}.json`;
      const uploadedJson = await uploadBlobToDrive(jsonBlob, jsonName, 'application/json', folders.backupsId, true);

      const excelBlob = buildWorkbookBlob(buildExcelSheets());
      await uploadBlobToDrive(
        excelBlob,
        `GK_Garage_Report_${todayISO()}.xlsx`,
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        folders.backupsId,
        true
      );

      const nowIso = new Date().toISOString();
      await saveBackupMetadata(uid, {
        fileName: jsonName,
        driveFileId: uploadedJson.id,
        backupType: 'manual',
        yearScope: 'ALL',
        entryCount: entries.length,
        paymentCount: payments.length,
        carBazarCount: carBazars.length,
        sizeBytes: jsonBlob.size,
        backupDate: nowIso,
      });
      await updateGarageProfile(uid, {
        lastDriveBackupAt: nowIso,
        driveFolderId: folders.backupsId,
        drivePhotosFolderId: folders.photosId,
      });
      await loadDriveList();
      onToast(
        lang === 'hi'
          ? 'Google Drive पर JSON और Excel बैकअप सुरक्षित सेव हो गए!'
          : 'JSON and Excel backups saved to Google Drive!'
      );
    } catch (err) {
      onToast((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadJson = () => {
    const jsonString = JSON.stringify(buildSnapshotPayload(), null, 2);
    const blob = new Blob([jsonString], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `GK_Garage_Backup_${todayISO()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const runMergeRestore = async (text: string) => {
    const parsed = JSON.parse(text);
    const res = await restoreFromSnapshot(uid, parsed, {
      entries: new Set(entries.map((e) => e.id)),
      payments: new Set(payments.map((p) => p.id)),
      carBazars: new Set(carBazars.map((c) => c.id)),
      parts: new Set(parts.map((p) => p.id)),
    });
    onToast(
      lang === 'hi'
        ? `Restore पूरा हुआ: ${res.restoredEntries} गाड़ियां, ${res.restoredPayments} पेमेंट, ${res.restoredCarBazars} डीलर खाते जोड़े गए।`
        : `Restore complete: added ${res.restoredEntries} entries, ${res.restoredPayments} payments, ${res.restoredCarBazars} Dealer Accounts.`
    );
  };

  const handleRestoreDriveFile = async (file: DriveFileInfo) => {
    setBusy(true);
    try {
      const text = await downloadDriveFileText(file.id, true);
      await runMergeRestore(text);
    } catch (err) {
      onToast((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleRestoreLocalFile = async (file?: File) => {
    if (!file) return;
    setBusy(true);
    try {
      const text = await file.text();
      await runMergeRestore(text);
    } catch (err) {
      onToast((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">{t.backup.title}</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">{t.backup.restoreNote}</p>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label={t.common.close}
            title={t.common.close}
            className="inline-flex items-center justify-center w-10 h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131A26] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      {needsEmailVerification && (
        <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-4 py-3 text-xs text-amber-900 dark:text-amber-200 flex flex-wrap items-center justify-between gap-2">
          <span>
            {lang === 'hi'
              ? 'सुरक्षा के लिए: Google Drive / JSON Restore करने से पहले कृपया अपना ईमेल वेरिफाई करें।'
              : 'For security: Please verify your email address before restoring from Google Drive or a backup file.'}
          </span>
          {onResendVerification && (
            <button
              type="button"
              onClick={() => onResendVerification()}
              className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-semibold cursor-pointer"
            >
              {t.auth.resendVerify}
            </button>
          )}
        </div>
      )}

      {/* Low Storage Warning */}
      {storageInfo && storageInfo.pct >= 80 && (
        <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-4 py-3 text-xs font-medium text-amber-800 dark:text-amber-300">
          {t.backup.lowStorage} ({storageInfo.usedMB} MB / {storageInfo.quotaMB} MB · {storageInfo.pct}%)
        </div>
      )}

      {/* Google Drive Status & Controls */}
      <div className="rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className={`w-11 h-11 rounded-xl flex items-center justify-center ${driveConnected ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400' : 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-400'}`}>
              <FolderSync className="w-5 h-5" />
            </div>
            <div>
              <div className="font-semibold text-slate-900 dark:text-slate-100">
                {driveConnected ? t.backup.driveConnected : t.backup.driveNotConnected}
              </div>
              <div className="text-xs text-slate-500">
                {t.backup.lastBackup}: {profile.lastDriveBackupAt ? new Date(profile.lastDriveBackupAt).toLocaleString('en-IN') : '—'}
                {photoStats.count > 0 ? ` · ${photoStats.count} photos${photoStats.kb ? ` (${photoStats.kb}KB)` : ''}` : ''}
                {storageInfo ? ` · Device: ${storageInfo.usedMB}MB / ${storageInfo.quotaMB}MB` : ''}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer mr-2">
              <input
                type="checkbox"
                disabled={!canBackup}
                checked={!!profile.autoBackupEnabled}
                onChange={(e) => canBackup && updateGarageProfile(uid, { autoBackupEnabled: e.target.checked })}
                className="rounded disabled:opacity-50"
              />
              {t.backup.autoBackup}
            </label>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer mr-2">
              <input
                type="checkbox"
                disabled={!canBackup}
                checked={!!profile.syncOnNewEntry}
                onChange={(e) => canBackup && updateGarageProfile(uid, { syncOnNewEntry: e.target.checked })}
                className="rounded disabled:opacity-50"
              />
              {t.backup.syncOnNewEntry}
            </label>
            {!driveConnected ? (
              <button
                type="button"
                disabled={busy}
                onClick={handleConnectDrive}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold cursor-pointer"
              >
                <FolderSync className="w-4 h-4" />
                {t.backup.connectDrive}
              </button>
            ) : canBackup ? (
              <button
                type="button"
                disabled={busy}
                onClick={handleBackupToDrive}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold cursor-pointer"
              >
                <CloudUpload className="w-4 h-4" />
                {busy ? t.common.loading : t.backup.backupNow}
              </button>
            ) : null}
          </div>
        </div>

        <div className="flex flex-wrap gap-2.5 pt-3 border-t border-slate-100 dark:border-slate-800">
          {canExport && (
            <>
              <button
                type="button"
                onClick={handleDownloadJson}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                <Download className="w-4 h-4" /> {t.backup.downloadJson}
              </button>
              <button
                type="button"
                onClick={() => exportWorkbookExcel(buildExcelSheets(), `GK_Garage_Full_${todayISO()}.xlsx`)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                <FileSpreadsheet className="w-4 h-4" /> {t.backup.downloadExcelAll}
              </button>
            </>
          )}
          {allowRestore && (
            <>
              <input ref={fileInputRef} type="file" accept=".json,application/json" className="hidden" onChange={(e) => handleRestoreLocalFile(e.target.files?.[0])} />
              <button
                type="button"
                disabled={busy}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-emerald-300 dark:border-emerald-800 text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 cursor-pointer"
              >
                <Upload className="w-4 h-4" /> {t.backup.restoreFromFile}
              </button>
            </>
          )}
        </div>
      </div>

      {/* Live Google Drive Backup Files */}
      {driveConnected && (
        <div className="rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Google Drive Files (Backups)</h3>
            <button type="button" onClick={loadDriveList} className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 dark:text-blue-400 cursor-pointer">
              <RefreshCw className="w-3.5 h-3.5" /> Refresh
            </button>
          </div>
          {driveFiles.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500">{t.backup.noBackups}</div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {driveFiles.map((f) => (
                <div key={f.id} className="px-5 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">{f.name}</div>
                    <div className="text-slate-500">
                      {f.modifiedTime ? new Date(f.modifiedTime).toLocaleString('en-IN') : ''}
                      {f.size ? ` · ${Math.max(1, Math.round(Number(f.size) / 1024))} KB` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {f.name.endsWith('.json') && allowRestore && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleRestoreDriveFile(f)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold cursor-pointer"
                      >
                        <HardDriveDownload className="w-3.5 h-3.5" /> Restore
                      </button>
                    )}
                    {allowDeleteFile && (
                      <button
                        type="button"
                        onClick={() => setDeleteFileTarget(f)}
                        className="p-1.5 rounded-lg text-red-600 hover:bg-red-50 dark:hover:bg-red-950/50 cursor-pointer"
                        title="Delete from Drive"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Firestore Backup Version History */}
      <div className="rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{t.backup.backupHistory}</h3>
        </div>
        {backups.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-500">{t.backup.noBackups}</div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {[...backups]
              .sort((a, b) => b.backupDate.localeCompare(a.backupDate))
              .map((b) => (
                <div key={b.id} className="px-5 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">{b.fileName}</div>
                    <div className="text-slate-500">
                      {new Date(b.backupDate).toLocaleString('en-IN')} · {b.entryCount} entries · {b.paymentCount} payments · {b.backupType}
                    </div>
                  </div>
                  <span className="font-mono text-slate-400">{Math.max(1, Math.round((b.sizeBytes || 0) / 1024))} KB</span>
                </div>
              ))}
          </div>
        )}
        {hasMoreBackups && onLoadMoreBackups && (
          <div className="px-5 py-3 border-t border-slate-100 dark:border-slate-800 flex justify-center">
            <button
              type="button"
              disabled={loadingMoreBackups}
              onClick={onLoadMoreBackups}
              className="h-8 px-4 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 text-xs font-semibold text-blue-700 dark:text-blue-300 cursor-pointer disabled:opacity-60"
            >
              {loadingMoreBackups
                ? lang === 'hi'
                  ? 'लोड हो रहा है...'
                  : 'Loading...'
                : lang === 'hi'
                ? 'और पुराने बैकअप लोड करें'
                : 'Load Older Backups'}
            </button>
          </div>
        )}
      </div>

      <ConfirmModal
        open={!!deleteFileTarget}
        danger
        title={lang === 'hi' ? 'Google Drive फाइल हटाएं?' : 'Delete file from Google Drive?'}
        message={deleteFileTarget?.name || ''}
        confirmLabel={t.common.delete}
        cancelLabel={t.common.cancel}
        onConfirm={async () => {
          if (deleteFileTarget) {
            try {
              await deleteDriveFile(deleteFileTarget.id, true);
              setDeleteFileTarget(null);
              await loadDriveList();
              onToast(lang === 'hi' ? 'Drive फाइल हटाई गई।' : 'Deleted from Google Drive.');
            } catch (err) {
              onToast((err as Error).message);
            }
          }
        }}
        onCancel={() => setDeleteFileTarget(null)}
      />
    </div>
  );
};

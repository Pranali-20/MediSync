import React, { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Save,
  CheckCircle2,
  Building2,
  Store,
  Layers,
  Building,
  Shield,
  Phone,
  Mail,
  MapPin,
  Users,
  UserPlus,
  History,
  ShieldCheck,
  X,
  AlertCircle,
  MessageCircle,
  Copy,
  Check,
  Clock,
  Truck,
  ExternalLink,
  Download,
  Upload,
} from 'lucide-react';
import { exportFullBackupJson, restoreFullBackupJson } from '../utils/erpStore';
import { useAuth } from '../context/AuthContext';
import { useApp } from '../context/AppContext';
import { Button } from '../components/common/Button';
import { Card } from '../components/common/Card';
import { Modal } from '../components/common/Modal';
import { PharmacyType, UserMember, AuditLogItem } from '../types';
import { userApi, auditApi } from '../services/extraApis';

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

export const SettingsPage: React.FC = () => {
  const { user, pharmacy, pharmacyType, updatePharmacyType, token, refreshUser } = useAuth();
  const { settings, updateSettings } = useApp();
  const [searchParams] = useSearchParams();

  const initialTab = searchParams.get('tab');
  const [activeTab, setActiveTab] = useState<'general' | 'digital' | 'team' | 'audit' | 'backup'>(
    initialTab === 'digital' || initialTab === 'team' || initialTab === 'audit' || initialTab === 'backup'
      ? initialTab
      : 'general'
  );
  const [backupMessage, setBackupMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [storeHours, setStoreHours] = useState('08:30 AM – 10:00 PM (Mon–Sun)');
  const [deliveryRadius, setDeliveryRadius] = useState('5 km Home Delivery');
  const [copiedCard, setCopiedCard] = useState(false);

  useEffect(() => {
    const t = searchParams.get('tab');
    if (t === 'digital' || t === 'team' || t === 'audit' || t === 'general') {
      setActiveTab(t);
    }
  }, [searchParams]);

  // General Settings State
  const [currentType, setCurrentType] = useState<PharmacyType>(pharmacyType || 'retail');
  const [pharmacyName, setPharmacyName] = useState(user?.pharmacyName || settings.pharmacyName);
  const [tagline, setTagline] = useState(settings.tagline);
  const [licenseNumber, setLicenseNumber] = useState(user?.licenseNumber || settings.licenseNumber);
  const [gstin, setGstin] = useState(user?.gstNumber || settings.gstin);
  const [address, setAddress] = useState(user?.address || settings.address);
  const [phone, setPhone] = useState(user?.phone || settings.phone);
  const [email, setEmail] = useState(user?.email || settings.email);
  const [isSaved, setIsSaved] = useState(false);
  const [savingGeneral, setSavingGeneral] = useState(false);

  // Team Management State
  const [teamUsers, setTeamUsers] = useState<UserMember[]>([]);
  const [loadingTeam, setLoadingTeam] = useState(false);
  const [showAddUserModal, setShowAddUserModal] = useState(false);
  const [newUserName, setNewUserName] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserPassword, setNewUserPassword] = useState('password123');
  const [newUserRole, setNewUserRole] = useState<'admin' | 'pharmacist' | 'staff'>('pharmacist');
  const [newUserPhone, setNewUserPhone] = useState('');
  const [submittingUser, setSubmittingUser] = useState(false);

  // Audit Logs State
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);
  const [loadingAudit, setLoadingAudit] = useState(false);
  const [auditFilter, setAuditFilter] = useState('ALL');

  // Feedback state
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (pharmacyType) {
      setCurrentType(pharmacyType);
    }
  }, [pharmacyType]);

  // Load team users
  const fetchTeam = async () => {
    setLoadingTeam(true);
    try {
      const res = await userApi.getUsers();
      setTeamUsers(res || []);
    } catch (err) {
      console.error('Failed to load team:', err);
    } finally {
      setLoadingTeam(false);
    }
  };

  // Load audit logs
  const fetchAuditLogs = async () => {
    setLoadingAudit(true);
    try {
      const res = await auditApi.getAuditLogs({ entity: auditFilter !== 'ALL' ? auditFilter : undefined });
      setAuditLogs(res?.data?.logs || res?.logs || []);
    } catch (err) {
      console.error('Failed to load audit logs:', err);
    } finally {
      setLoadingAudit(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'team') fetchTeam();
    if (activeTab === 'audit') fetchAuditLogs();
  }, [activeTab, auditFilter]);

  const handleGeneralSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingGeneral(true);
    setIsSaved(false);

    try {
      if (token) {
        await fetch(`${API_BASE_URL}/pharmacy`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            name: pharmacyName,
            tagline,
            licenseNumber,
            gstNumber: gstin,
            address,
            phone,
            email,
          }),
        });

        if (currentType !== pharmacyType) {
          await updatePharmacyType(currentType);
        }

        await refreshUser();
      }

      updateSettings({
        pharmacyName,
        pharmacyType: currentType,
        tagline,
        licenseNumber,
        gstin,
        address,
        phone,
        email,
      });

      setIsSaved(true);
      setTimeout(() => setIsSaved(false), 4000);
    } catch (err: any) {
      alert('Failed to save settings: ' + err.toString());
    } finally {
      setSavingGeneral(false);
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingUser(true);
    setFeedback(null);

    try {
      await userApi.createUser({
        name: newUserName,
        email: newUserEmail,
        password: newUserPassword,
        role: newUserRole,
        phone: newUserPhone,
      });

      setFeedback({ type: 'success', text: `Team member ${newUserName} added successfully!` });
      setShowAddUserModal(false);
      setNewUserName('');
      setNewUserEmail('');
      fetchTeam();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.toString() || 'Failed to add user.' });
    } finally {
      setSubmittingUser(false);
    }
  };

  const handleRoleChange = async (userId: string, newRole: string) => {
    try {
      await userApi.updateUserRole(userId, { role: newRole });
      fetchTeam();
    } catch (err: any) {
      alert('Failed to update role.');
    }
  };

  return (
    <div className="space-y-6 max-w-5xl mx-auto pb-12">
      {/* Header */}
      <div>
        <h1 className="text-xl font-bold text-brand-text">Pharmacy Settings & Configuration</h1>
        <p className="text-xs text-brand-muted mt-0.5">
          Manage your operational mode, hospital/retail workflows, team access permissions, and accountability logs.
        </p>
      </div>

      {feedback && (
        <div className={`p-3 rounded-lg border text-xs flex items-center justify-between ${feedback.type === 'success' ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-red-50 border-red-200 text-red-800'}`}>
          <div className="flex items-center gap-2">
            {feedback.type === 'success' ? <CheckCircle2 className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
            <span>{feedback.text}</span>
          </div>
          <button onClick={() => setFeedback(null)} className="text-gray-500 hover:text-gray-800"><X className="w-3.5 h-3.5" /></button>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex border-b border-brand-border gap-6 text-xs font-semibold overflow-x-auto">
        <button
          onClick={() => setActiveTab('general')}
          className={`pb-2.5 whitespace-nowrap transition-colors border-b-2 ${activeTab === 'general' ? 'border-pharmagreen-600 text-pharmagreen-700' : 'border-transparent text-brand-muted hover:text-brand-text'}`}
        >
          General & Operating Mode
        </button>
        <button
          onClick={() => setActiveTab('digital')}
          className={`pb-2.5 whitespace-nowrap transition-colors border-b-2 ${activeTab === 'digital' ? 'border-pharmagreen-600 text-pharmagreen-700' : 'border-transparent text-brand-muted hover:text-brand-text'}`}
        >
          Digital Store Card
        </button>
        <button
          onClick={() => setActiveTab('team')}
          className={`pb-2.5 whitespace-nowrap transition-colors border-b-2 ${activeTab === 'team' ? 'border-pharmagreen-600 text-pharmagreen-700' : 'border-transparent text-brand-muted hover:text-brand-text'}`}
        >
          Team & Access Roles ({teamUsers.length})
        </button>
        <button
          onClick={() => setActiveTab('audit')}
          className={`pb-2.5 whitespace-nowrap transition-colors border-b-2 ${activeTab === 'audit' ? 'border-pharmagreen-600 text-pharmagreen-700' : 'border-transparent text-brand-muted hover:text-brand-text'}`}
        >
          System Audit Trail ({auditLogs.length})
        </button>
        <button
          onClick={() => setActiveTab('backup')}
          className={`pb-2.5 whitespace-nowrap transition-colors border-b-2 ${activeTab === 'backup' ? 'border-pharmagreen-600 text-pharmagreen-700' : 'border-transparent text-brand-muted hover:text-brand-text'}`}
        >
          Backup &amp; Restore
        </button>
      </div>

      {/* TAB: BACKUP & RESTORE (MODULE 06 ADMINISTRATION) */}
      {activeTab === 'backup' && (
        <div className="space-y-4">
          {backupMessage && (
            <div className={`p-3 rounded-sm border text-xs font-semibold ${backupMessage.type === 'success' ? 'bg-emerald-50 border-emerald-300 text-emerald-800' : 'bg-red-50 border-red-300 text-red-800'}`}>
              {backupMessage.text}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Card title="Download Full Backup (JSON)" subtitle="Includes medicines, batches, suppliers, sales, Khata, vouchers, bank entries, stock transfers & settings.">
              <div className="space-y-3 text-xs">
                <p className="text-slate-600 leading-relaxed">
                  Keep a safe offline copy of your entire pharmacy database on your computer or Google Drive before updating or moving machines.
                </p>
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  icon={<Download className="w-4 h-4" />}
                  onClick={() => {
                    const json = exportFullBackupJson();
                    const blob = new Blob([json], { type: 'application/json' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `medisync-backup-${new Date().toISOString().slice(0, 10)}.json`;
                    document.body.appendChild(a);
                    a.click();
                    document.body.removeChild(a);
                    URL.revokeObjectURL(url);
                    setBackupMessage({ type: 'success', text: 'Full JSON backup downloaded successfully.' });
                  }}
                >
                  Download Backup File
                </Button>
              </div>
            </Card>

            <Card title="Restore from Backup File" subtitle="Re-import a previously saved MediSync JSON backup file.">
              <div className="space-y-3 text-xs">
                <p className="text-slate-600 leading-relaxed">
                  Restoring overwrites local workspace records with the selected backup. Refresh the page after restoring to reload all modules.
                </p>
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-sm bg-white border border-[#9FB3C8] text-[#0F3D6E] hover:bg-[#EFF6FF] font-bold cursor-pointer">
                  <input
                    type="file"
                    accept=".json,application/json"
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      try {
                        const text = await file.text();
                        const res = restoreFullBackupJson(text);
                        setBackupMessage({
                          type: 'success',
                          text: `Restored ${res.restoredKeys} data store(s) from "${file.name}". Please refresh the browser tab to apply.`,
                        });
                      } catch (err: any) {
                        setBackupMessage({
                          type: 'error',
                          text: err?.message || 'Invalid backup file.',
                        });
                      } finally {
                        e.target.value = '';
                      }
                    }}
                  />
                  <Upload className="w-4 h-4" />
                  <span>Select Backup JSON &amp; Restore</span>
                </label>
              </div>
            </Card>
          </div>

          {/* Role Privileges Matrix */}
          <Card title="Role Privileges Matrix (06 · Administration)" subtitle="Module-level access rights across MediSync ERP" noPadding>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#E6EDF5] text-[#0F3D6E] font-bold text-[10px] uppercase border-b border-[#9FB3C8]">
                  <tr>
                    <th className="px-3 py-2">Module</th>
                    <th className="px-3 py-2 text-center">Admin / Owner</th>
                    <th className="px-3 py-2 text-center">Pharmacist</th>
                    <th className="px-3 py-2 text-center">Staff</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {[
                    ['01 · Purchase & Bill Import', 'Full Access', 'Full Access', 'View Only'],
                    ['02 · Sales & Counter POS', 'Full Access', 'Full Access', 'Billing Only'],
                    ['03 · Stocks, Godown & Expiry', 'Full Access', 'Full Access', 'View / Scan'],
                    ['04 · Accounts, Bank & Statements', 'Full Access', 'View & Cash Tally', 'No Access'],
                    ['05 · Reports & GST Exports', 'Full Access', 'Standard Reports', 'No Access'],
                    ['06 · Users, Roles & Backup', 'Full Access', 'No Access', 'No Access'],
                  ].map(([mod, adm, ph, st]) => (
                    <tr key={mod}>
                      <td className="px-3 py-2 font-semibold text-slate-900">{mod}</td>
                      <td className="px-3 py-2 text-center font-bold text-emerald-700">{adm}</td>
                      <td className="px-3 py-2 text-center text-blue-800">{ph}</td>
                      <td className="px-3 py-2 text-center text-slate-600">{st}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {/* TAB: SMARTCAREPLUS-STYLE DIGITAL PHARMACY PROFILE CARD */}
      {activeTab === 'digital' && (() => {
        const displayPhone = phone || user?.phone || '';
        const digits = displayPhone.replace(/\D/g, '');
        const waDigits = digits.length === 10 ? `91${digits}` : digits;
        const waOrderUrl = waDigits
          ? `https://wa.me/${waDigits}?text=${encodeURIComponent(`Hello ${pharmacyName || 'Pharmacy'}, I would like to order medicines / upload my prescription.`)}`
          : `https://wa.me/?text=${encodeURIComponent(`Hello ${pharmacyName || 'Pharmacy'}, I would like to order medicines / upload my prescription.`)}`;
        const shareText = [
          `${pharmacyName || 'MediSync Pharmacy'} (${currentType.toUpperCase()})`,
          tagline,
          address ? `Address: ${address}` : '',
          displayPhone ? `Call / WhatsApp: ${displayPhone}` : '',
          `Hours: ${storeHours}`,
          `Delivery: ${deliveryRadius}`,
          licenseNumber ? `Drug License: ${licenseNumber}` : '',
          gstin ? `GSTIN: ${gstin}` : '',
          `Order on WhatsApp: ${waOrderUrl}`,
        ].filter(Boolean).join('\n');

        return (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Live Shareable Store Card Preview */}
            <div className="bg-gradient-to-br from-pharmagreen-800 via-pharmagreen-700 to-emerald-600 text-white rounded-2xl p-6 shadow-xl space-y-5 relative overflow-hidden">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/15 text-[10px] font-bold uppercase tracking-wider">
                    <ShieldCheck className="w-3 h-3" /> Verified {currentType} Pharmacy
                  </span>
                  <h2 className="text-xl font-bold mt-2 leading-tight">{pharmacyName || 'MediSync Pharmacy'}</h2>
                  <p className="text-xs text-emerald-100 mt-1">{tagline || 'Smarter Pharmacy. Healthier Tomorrow.'}</p>
                </div>
                <div className="w-11 h-11 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                  <Store className="w-6 h-6 text-white" />
                </div>
              </div>

              <div className="space-y-2 text-xs text-emerald-50 border-t border-white/15 pt-4">
                <div className="flex items-center gap-2">
                  <Clock className="w-4 h-4 text-emerald-200 shrink-0" />
                  <span>{storeHours}</span>
                </div>
                <div className="flex items-center gap-2">
                  <Truck className="w-4 h-4 text-emerald-200 shrink-0" />
                  <span>{deliveryRadius}</span>
                </div>
                {address && (
                  <div className="flex items-start gap-2">
                    <MapPin className="w-4 h-4 text-emerald-200 shrink-0 mt-0.5" />
                    <span>{address}</span>
                  </div>
                )}
                {displayPhone && (
                  <div className="flex items-center gap-2">
                    <Phone className="w-4 h-4 text-emerald-200 shrink-0" />
                    <span className="font-mono">{displayPhone}</span>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap gap-2 text-[10px] font-mono text-emerald-100 pt-1">
                {licenseNumber && <span className="px-2 py-0.5 rounded bg-black/20">DL: {licenseNumber}</span>}
                {gstin && <span className="px-2 py-0.5 rounded bg-black/20">GSTIN: {gstin}</span>}
              </div>

              <div className="flex flex-wrap gap-2.5 pt-2">
                <a
                  href={waOrderUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white text-pharmagreen-900 font-bold text-xs hover:bg-emerald-50 transition-colors shadow-sm"
                >
                  <MessageCircle className="w-4 h-4 text-emerald-600" />
                  WhatsApp Order Link
                  <ExternalLink className="w-3 h-3 text-gray-400" />
                </a>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(shareText);
                      setCopiedCard(true);
                      setTimeout(() => setCopiedCard(false), 2500);
                    } catch {
                      setFeedback({ type: 'error', text: 'Could not access clipboard. Select and copy manually.' });
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white/15 border border-white/25 text-white font-semibold text-xs hover:bg-white/25 transition-colors"
                >
                  {copiedCard ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                  {copiedCard ? 'Copied!' : 'Copy Store Card'}
                </button>
              </div>
            </div>

            {/* Customize Storefront Card Fields */}
            <div className="bg-white rounded-2xl border border-brand-border p-5 space-y-4 shadow-2xs">
              <div>
                <h3 className="text-sm font-bold text-gray-900">Customize Digital Pharmacy Card</h3>
                <p className="text-xs text-brand-muted mt-0.5">
                  Give customers a direct WhatsApp ordering & refill card (update name, phone, license, and GSTIN in General settings).
                </p>
              </div>

              <div className="space-y-3 text-xs">
                <div>
                  <label className="block text-[11px] font-semibold text-gray-700 mb-1">Store Operating Hours</label>
                  <input
                    type="text"
                    value={storeHours}
                    onChange={(e) => setStoreHours(e.target.value)}
                    className="w-full bg-[#F8FAF9] border border-brand-border rounded-lg px-3 py-2 focus:outline-none focus:ring-1 focus:ring-pharmagreen-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-gray-700 mb-1">Delivery Area / Radius</label>
                  <input
                    type="text"
                    value={deliveryRadius}
                    onChange={(e) => setDeliveryRadius(e.target.value)}
                    className="w-full bg-[#F8FAF9] border border-brand-border rounded-lg px-3 py-2 focus:outline-none focus:ring-1 focus:ring-pharmagreen-500"
                  />
                </div>
                <div className="p-3 rounded-xl bg-[#F8FAF9] border border-brand-border space-y-1 text-[11px] text-gray-600">
                  <div className="font-semibold text-gray-800">Ready-to-share message preview:</div>
                  <pre className="whitespace-pre-wrap font-sans text-[11px] text-gray-600 leading-relaxed">{shareText}</pre>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* TAB 1: GENERAL & PHARMACY TYPE */}
      {activeTab === 'general' && (
        <form onSubmit={handleGeneralSubmit} className="space-y-6">
          {/* Pharmacy Type Selection */}
          <div className="bg-white rounded-xl border border-brand-border p-5 space-y-4 shadow-2xs">
            <div>
              <h2 className="text-xs font-bold text-gray-900 uppercase tracking-wider">
                Pharmacy Operating Model
              </h2>
              <p className="text-xs text-brand-muted mt-0.5">
                Selecting a model dynamically tailors your dashboard, sidebar navigation, patient records, and dispensing workflows.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
              {/* Option 1: Hospital */}
              <div
                onClick={() => setCurrentType('hospital')}
                className={`p-4 rounded-xl border-2 transition-all cursor-pointer select-none ${
                  currentType === 'hospital'
                    ? 'border-pharmagreen-600 bg-emerald-50/50 ring-1 ring-pharmagreen-500'
                    : 'border-brand-border bg-white hover:border-gray-300'
                }`}
              >
                <div className="flex items-center gap-2 mb-2">
                  <div className={`p-2 rounded-lg ${currentType === 'hospital' ? 'bg-pharmagreen-600 text-white' : 'bg-gray-100 text-gray-600'}`}>
                    <Building className="w-4 h-4" />
                  </div>
                  <span className="font-bold text-xs text-gray-900">Hospital-Attached</span>
                </div>
                <p className="text-[11px] text-brand-muted leading-relaxed">
                  Inpatient/outpatient queues, doctor prescriptions, clinical verification & batch-level FEFO dispensing.
                </p>
              </div>

              {/* Option 2: Retail */}
              <div
                onClick={() => setCurrentType('retail')}
                className={`p-4 rounded-xl border-2 transition-all cursor-pointer select-none ${
                  currentType === 'retail'
                    ? 'border-pharmagreen-600 bg-emerald-50/50 ring-1 ring-pharmagreen-500'
                    : 'border-brand-border bg-white hover:border-gray-300'
                }`}
              >
                <div className="flex items-center gap-2 mb-2">
                  <div className={`p-2 rounded-lg ${currentType === 'retail' ? 'bg-pharmagreen-600 text-white' : 'bg-gray-100 text-gray-600'}`}>
                    <Store className="w-4 h-4" />
                  </div>
                  <span className="font-bold text-xs text-gray-900">Open-Counter / Retail</span>
                </div>
                <p className="text-[11px] text-brand-muted leading-relaxed">
                  Fast counter POS billing, customer receipts, OTC catalog, inventory restocking & sales revenue analytics.
                </p>
              </div>

              {/* Option 3: Hybrid */}
              <div
                onClick={() => setCurrentType('hybrid')}
                className={`p-4 rounded-xl border-2 transition-all cursor-pointer select-none ${
                  currentType === 'hybrid'
                    ? 'border-pharmagreen-600 bg-emerald-50/50 ring-1 ring-pharmagreen-500'
                    : 'border-brand-border bg-white hover:border-gray-300'
                }`}
              >
                <div className="flex items-center gap-2 mb-2">
                  <div className={`p-2 rounded-lg ${currentType === 'hybrid' ? 'bg-pharmagreen-600 text-white' : 'bg-gray-100 text-gray-600'}`}>
                    <Layers className="w-4 h-4" />
                  </div>
                  <span className="font-bold text-xs text-gray-900">Hybrid (Combined)</span>
                </div>
                <p className="text-[11px] text-brand-muted leading-relaxed">
                  Both Hospital Dispensing and Retail POS Billing concurrently operating on a single unified inventory.
                </p>
              </div>
            </div>
          </div>

          {/* Pharmacy Profile Details */}
          <div className="bg-white rounded-xl border border-brand-border p-5 space-y-4 shadow-2xs">
            <h2 className="text-xs font-bold text-gray-900 uppercase tracking-wider">
              Store & License Information
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="block text-[11px] font-semibold text-gray-700 mb-1">Pharmacy Name</label>
                <input
                  type="text"
                  required
                  value={pharmacyName}
                  onChange={(e) => setPharmacyName(e.target.value)}
                  className="w-full bg-[#F8FAF9] border border-brand-border rounded-lg px-3 py-2 focus:outline-none focus:ring-1 focus:ring-pharmagreen-500"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-gray-700 mb-1">Pharmacy Tagline</label>
                <input
                  type="text"
                  value={tagline}
                  onChange={(e) => setTagline(e.target.value)}
                  className="w-full bg-[#F8FAF9] border border-brand-border rounded-lg px-3 py-2 focus:outline-none focus:ring-1 focus:ring-pharmagreen-500"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-gray-700 mb-1">Drug License #</label>
                <input
                  type="text"
                  value={licenseNumber}
                  onChange={(e) => setLicenseNumber(e.target.value)}
                  className="w-full bg-[#F8FAF9] border border-brand-border rounded-lg px-3 py-2 focus:outline-none focus:ring-1 focus:ring-pharmagreen-500"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-gray-700 mb-1">GSTIN</label>
                <input
                  type="text"
                  value={gstin}
                  onChange={(e) => setGstin(e.target.value)}
                  className="w-full bg-[#F8FAF9] border border-brand-border rounded-lg px-3 py-2 focus:outline-none focus:ring-1 focus:ring-pharmagreen-500"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-gray-700 mb-1">Official Phone</label>
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full bg-[#F8FAF9] border border-brand-border rounded-lg px-3 py-2 focus:outline-none focus:ring-1 focus:ring-pharmagreen-500"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-gray-700 mb-1">Contact Email</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full bg-[#F8FAF9] border border-brand-border rounded-lg px-3 py-2 focus:outline-none focus:ring-1 focus:ring-pharmagreen-500"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-gray-700 mb-1">Store / Hospital Address</label>
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="w-full bg-[#F8FAF9] border border-brand-border rounded-lg px-3 py-2 focus:outline-none focus:ring-1 focus:ring-pharmagreen-500"
                />
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between pt-2">
            {isSaved ? (
              <span className="text-xs text-pharmagreen-700 font-semibold flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" /> Configuration saved successfully!
              </span>
            ) : (
              <span />
            )}

            <Button
              type="submit"
              variant="primary"
              size="md"
              loading={savingGeneral}
              icon={<Save className="w-4 h-4" />}
              className="text-xs font-bold"
            >
              Save Configuration
            </Button>
          </div>
        </form>
      )}

      {/* TAB 2: TEAM & ACCESS ROLES */}
      {activeTab === 'team' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between bg-white p-4 rounded-xl border border-brand-border shadow-2xs">
            <div>
              <h2 className="text-sm font-bold text-gray-900 flex items-center gap-2">
                <Users className="w-4 h-4 text-pharmagreen-600" />
                Pharmacy Staff & Role Permissions
              </h2>
              <p className="text-xs text-brand-muted mt-0.5">
                Assign roles (Admin, Pharmacist, Staff) to control operational capabilities across billing, purchases, and stock adjustments.
              </p>
            </div>

            <Button
              variant="primary"
              size="sm"
              icon={<UserPlus className="w-4 h-4" />}
              onClick={() => setShowAddUserModal(true)}
              className="text-xs"
            >
              + Add User
            </Button>
          </div>

          {loadingTeam ? (
            <div className="text-center py-16 text-xs text-brand-muted">Loading team members...</div>
          ) : teamUsers.length === 0 ? (
            <div className="bg-white rounded-xl border border-brand-border p-12 text-center text-xs text-brand-muted">
              No additional team members added.
            </div>
          ) : (
            <div className="bg-white rounded-xl border border-brand-border overflow-hidden shadow-2xs">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F8FAF9] text-brand-muted font-semibold border-b border-brand-border">
                  <tr>
                    <th className="px-4 py-3">Member Name</th>
                    <th className="px-4 py-3">Email Address</th>
                    <th className="px-4 py-3">Role / Access Level</th>
                    <th className="px-4 py-3">Shift Hours</th>
                    <th className="px-4 py-3">Joined Date</th>
                    <th className="px-4 py-3 text-right">Role Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-brand-border">
                  {teamUsers.map((member) => (
                    <tr key={member._id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-bold text-gray-900">{member.name}</td>
                      <td className="px-4 py-3 text-brand-muted font-mono">{member.email}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            member.role === 'admin'
                              ? 'bg-purple-100 text-purple-800'
                              : member.role === 'pharmacist'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-gray-100 text-gray-800'
                          }`}
                        >
                          {member.role.toUpperCase()}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-gray-600">{member.shiftHours || '08:00 AM - 04:00 PM'}</td>
                      <td className="px-4 py-3 text-brand-muted">{new Date(member.createdAt).toLocaleDateString()}</td>
                      <td className="px-4 py-3 text-right">
                        <select
                          value={member.role}
                          onChange={(e) => handleRoleChange(member._id, e.target.value)}
                          className="text-[11px] bg-[#F8FAF9] border border-brand-border rounded px-2 py-1 font-semibold focus:outline-none"
                        >
                          <option value="admin">Admin / Owner</option>
                          <option value="pharmacist">Pharmacist</option>
                          <option value="staff">Staff (Limited)</option>
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: SYSTEM AUDIT TRAIL */}
      {activeTab === 'audit' && (
        <div className="space-y-4">
          <div className="bg-white rounded-xl border border-brand-border p-4 shadow-2xs flex flex-col sm:flex-row items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-gray-900 flex items-center gap-2">
                <History className="w-4 h-4 text-pharmagreen-600" />
                Immutable System Audit Trail
              </h2>
              <p className="text-xs text-brand-muted mt-0.5">
                Complete traceability for inventory corrections, purchases, sales returns, and master changes.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-[11px] text-brand-muted">Filter Entity:</span>
              <select
                value={auditFilter}
                onChange={(e) => setAuditFilter(e.target.value)}
                className="text-xs bg-[#F8FAF9] border border-brand-border rounded-lg px-2.5 py-1.5 focus:outline-none"
              >
                <option value="ALL">All Entities</option>
                <option value="Batch">Batch Adjustments</option>
                <option value="PurchaseOrder">Purchase Orders</option>
                <option value="Sale">Sales & Returns</option>
                <option value="Medicine">Medicine Master</option>
                <option value="User">User Management</option>
              </select>
            </div>
          </div>

          {loadingAudit ? (
            <div className="text-center py-16 text-xs text-brand-muted">Loading audit log records...</div>
          ) : auditLogs.length === 0 ? (
            <div className="bg-white rounded-xl border border-brand-border p-12 text-center text-xs text-brand-muted">
              No audit logs recorded matching this filter.
            </div>
          ) : (
            <div className="bg-white rounded-xl border border-brand-border overflow-hidden shadow-2xs">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F8FAF9] text-brand-muted font-semibold border-b border-brand-border">
                  <tr>
                    <th className="px-4 py-3">Timestamp</th>
                    <th className="px-4 py-3">Action Event</th>
                    <th className="px-4 py-3">Entity</th>
                    <th className="px-4 py-3">User</th>
                    <th className="px-4 py-3">Description</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-brand-border">
                  {auditLogs.map((log) => (
                    <tr key={log._id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-mono text-brand-muted">
                        {new Date(log.createdAt).toLocaleString()}
                      </td>
                      <td className="px-4 py-3">
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-gray-100 text-gray-800 font-mono">
                          {log.action}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-semibold text-gray-700">{log.entity}</td>
                      <td className="px-4 py-3">
                        <span className="font-semibold text-gray-900">{log.userName}</span>
                        <span className="block text-[10px] text-gray-400">({log.userRole})</span>
                      </td>
                      <td className="px-4 py-3 text-gray-800 leading-relaxed">{log.description}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ADD USER MODAL */}
      {showAddUserModal && (
        <Modal
          isOpen={showAddUserModal}
          onClose={() => setShowAddUserModal(false)}
          title="Add New Pharmacy User"
          maxWidth="md"
        >
          <form onSubmit={handleCreateUser} className="space-y-4 text-xs">
            <div>
              <label className="block text-[11px] font-semibold text-gray-700 mb-1">Full Name *</label>
              <input
                type="text"
                required
                value={newUserName}
                onChange={(e) => setNewUserName(e.target.value)}
                placeholder="e.g. Dr. Priya Nair"
                className="w-full bg-[#F8FAF9] border border-brand-border rounded-lg px-3 py-2 focus:outline-none focus:ring-1 focus:ring-pharmagreen-500"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-gray-700 mb-1">Email Address *</label>
                <input
                  type="email"
                  required
                  value={newUserEmail}
                  onChange={(e) => setNewUserEmail(e.target.value)}
                  placeholder="priya@pharmacy.com"
                  className="w-full bg-[#F8FAF9] border border-brand-border rounded-lg px-3 py-2 focus:outline-none focus:ring-1 focus:ring-pharmagreen-500"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-gray-700 mb-1">Initial Password *</label>
                <input
                  type="password"
                  required
                  value={newUserPassword}
                  onChange={(e) => setNewUserPassword(e.target.value)}
                  className="w-full bg-[#F8FAF9] border border-brand-border rounded-lg px-3 py-2 focus:outline-none focus:ring-1 focus:ring-pharmagreen-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-gray-700 mb-1">User Role *</label>
                <select
                  value={newUserRole}
                  onChange={(e) => setNewUserRole(e.target.value as any)}
                  className="w-full bg-[#F8FAF9] border border-brand-border rounded-lg px-3 py-2 focus:outline-none focus:ring-1 focus:ring-pharmagreen-500"
                >
                  <option value="pharmacist">Pharmacist (Full Ops)</option>
                  <option value="admin">Owner / Admin</option>
                  <option value="staff">Staff (POS & View Only)</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-gray-700 mb-1">Phone Number</label>
                <input
                  type="text"
                  value={newUserPhone}
                  onChange={(e) => setNewUserPhone(e.target.value)}
                  placeholder="+91 98000 00000"
                  className="w-full bg-[#F8FAF9] border border-brand-border rounded-lg px-3 py-2 focus:outline-none focus:ring-1 focus:ring-pharmagreen-500"
                />
              </div>
            </div>

            <div className="pt-3 border-t border-brand-border flex justify-end gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setShowAddUserModal(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" size="sm" loading={submittingUser}>
                Create User Account
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
};
export default SettingsPage;

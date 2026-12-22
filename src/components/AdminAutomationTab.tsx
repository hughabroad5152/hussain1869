import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  FolderGit2,
  Loader2,
  Plus,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  XCircle,
} from 'lucide-react';
import { downloadCsv } from '../lib/csv';
import { formatTimeAgo } from '../lib/format';
import {
  classifyFileEventWithAi,
  fetchAiStatus,
  testAlertWebhook,
} from '../services/aiService';
import {
  createClassificationJob,
  DEFAULT_AUTOMATION_SETTINGS,
  deleteAutomationRule,
  fetchAutomationRules,
  fetchAutomationSettings,
  fetchClassificationJobs,
  reviewClassificationJob,
  saveAutomationRule,
  saveAutomationSettings,
  toggleAutomationRule,
} from '../services/automationService';
import {
  AutomationRule,
  AutomationSettings,
  ClassificationCategory,
  FileClassificationJob,
  FileClassificationResult,
  RuleMatchType,
} from '../types';

const CLASSIFICATION_CATEGORIES: ClassificationCategory[] = [
  'Invoices',
  'Contracts',
  'Media',
  'Reports',
  'Personal',
  'Archive',
  'Needs_Review',
];

interface AdminAutomationTabProps {
  onJumpToStorage: () => void;
  onNotify: (msg: string) => void;
  onReviewCountChange?: (count: number) => void;
  onIntegrityOverdueChange?: (overdue: boolean) => void;
}

export function AdminAutomationTab({
  onJumpToStorage,
  onNotify,
  onReviewCountChange,
  onIntegrityOverdueChange,
}: AdminAutomationTabProps) {
  const [aiStatus, setAiStatus] = useState<{ configured: boolean; model: string } | null>(null);
  const [rules, setRules] = useState<AutomationRule[]>([]);
  const [jobs, setJobs] = useState<FileClassificationJob[]>([]);
  const [settings, setSettings] = useState<Omit<AutomationSettings, 'updatedBy' | 'updatedAtMs'>>(
    DEFAULT_AUTOMATION_SETTINGS
  );
  const [loading, setLoading] = useState(true);

  // Live Classifier form
  const [evSource, setEvSource] = useState('gmail');
  const [evFilename, setEvFilename] = useState('');
  const [evMime, setEvMime] = useState('application/pdf');
  const [evSender, setEvSender] = useState('');
  const [evSummary, setEvSummary] = useState('');
  const [classifying, setClassifying] = useState(false);
  const [classifyError, setClassifyError] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<
    (FileClassificationResult & { matched_rule?: string | null }) | null
  >(null);

  // New Rule form
  const [ruleName, setRuleName] = useState('');
  const [ruleMatchType, setRuleMatchType] = useState<RuleMatchType>('keyword');
  const [ruleMatchValue, setRuleMatchValue] = useState('');
  const [ruleCategory, setRuleCategory] = useState<ClassificationCategory>('Invoices');
  const [ruleFolder, setRuleFolder] = useState('/Invoices/2026');
  const [ruleRenameTpl, setRuleRenameTpl] = useState('YYYY-MM-DD_<Category>_<ShortSlug>.<ext>');
  const [ruleNotify, setRuleNotify] = useState('slack, email');
  const [ruleBackup, setRuleBackup] = useState(true);
  const [ruleApproval, setRuleApproval] = useState(false);
  const [savingRule, setSavingRule] = useState(false);

  // Settings / Webhook
  const [savingSettings, setSavingSettings] = useState(false);
  const [testingWebhook, setTestingWebhook] = useState(false);
  const [busyJobId, setBusyJobId] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [status, r, j, s] = await Promise.all([
        fetchAiStatus().catch(() => ({ configured: false, model: 'gemini-helium' })),
        fetchAutomationRules(false),
        fetchClassificationJobs(),
        fetchAutomationSettings(),
      ]);
      setAiStatus(status);
      setRules(r);
      setJobs(j);
      if (s) {
        setSettings({
          integrityReminderDays: s.integrityReminderDays,
          lastIntegrityCheckMs: s.lastIntegrityCheckMs,
          webhookUrl: s.webhookUrl,
          webhookEnabled: s.webhookEnabled,
          autoBackupVerify: s.autoBackupVerify,
          renameTemplate: s.renameTemplate,
        });
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const pendingReviewJobs = useMemo(
    () => jobs.filter((j) => j.status === 'needs_review'),
    [jobs]
  );

  const integrityOverdue = useMemo(() => {
    if (!settings.lastIntegrityCheckMs) return true;
    const dueMs = settings.lastIntegrityCheckMs + settings.integrityReminderDays * 86_400_000;
    return Date.now() >= dueMs;
  }, [settings.lastIntegrityCheckMs, settings.integrityReminderDays]);

  useEffect(() => {
    onReviewCountChange?.(pendingReviewJobs.length);
  }, [pendingReviewJobs.length, onReviewCountChange]);

  useEffect(() => {
    onIntegrityOverdueChange?.(integrityOverdue);
  }, [integrityOverdue, onIntegrityOverdueChange]);

  const handleClassify = async (e: React.FormEvent) => {
    e.preventDefault();
    setClassifyError(null);
    if (!evFilename.trim()) {
      setClassifyError('Enter a filename to classify.');
      return;
    }
    setClassifying(true);
    try {
      const result = await classifyFileEventWithAi({
        source: evSource,
        filename: evFilename.trim(),
        mime_type: evMime.trim() || 'application/octet-stream',
        sender: evSender.trim() || 'unknown',
        summary: evSummary.trim(),
        rules,
      });
      setLastResult(result);
      const savedJob = await createClassificationJob({
        source: evSource,
        originalFilename: evFilename.trim(),
        mimeType: evMime.trim() || 'application/octet-stream',
        sender: evSender.trim() || 'unknown',
        summary: evSummary.trim(),
        category: result.category,
        targetFolder: result.target_folder,
        newFilename: result.new_filename,
        backupRequired: result.backup_required,
        backupVerified: !result.needs_human_approval && settings.autoBackupVerify,
        notifyChannels: result.notify_channels,
        needsHumanApproval: result.needs_human_approval,
        confidence: result.confidence,
        sensitivity: result.sensitivity,
        reason: result.reason,
      });
      setJobs((prev) => [savedJob, ...prev]);
      onNotify(
        result.needs_human_approval
          ? 'Queued for human approval (low confidence or sensitive data).'
          : `Auto-routed to ${result.target_folder}.`
      );
    } catch (err) {
      setClassifyError(err instanceof Error ? err.message : 'Classification failed.');
    } finally {
      setClassifying(false);
    }
  };

  const handleReviewJob = async (job: FileClassificationJob, decision: 'approved' | 'rejected') => {
    setBusyJobId(job.id);
    try {
      await reviewClassificationJob(
        job.id,
        decision,
        decision === 'approved'
          ? `Approved by admin and routed to ${job.targetFolder}`
          : 'Rejected by admin during manual review'
      );
      setJobs((prev) =>
        prev.map((j) =>
          j.id === job.id
            ? {
                ...j,
                status: decision,
                needsHumanApproval: false,
                backupVerified: decision === 'approved' ? true : j.backupVerified,
              }
            : j
        )
      );
      onNotify(decision === 'approved' ? `Approved "${job.newFilename}".` : `Rejected "${job.originalFilename}".`);
    } catch {
      onNotify('Could not update review queue item.');
    } finally {
      setBusyJobId(null);
    }
  };

  const handleAddRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ruleName.trim() || !ruleMatchValue.trim() || !ruleFolder.trim()) {
      onNotify('Enter a rule name, match value, and target folder.');
      return;
    }
    setSavingRule(true);
    try {
      const created = await saveAutomationRule({
        name: ruleName.trim(),
        enabled: true,
        matchType: ruleMatchType,
        matchValue: ruleMatchValue.trim(),
        category: ruleCategory,
        targetFolder: ruleFolder.trim(),
        renameTemplate: ruleRenameTpl.trim() || 'YYYY-MM-DD_<Category>_<ShortSlug>.<ext>',
        backupRequired: ruleBackup,
        requireApproval: ruleApproval,
        notifyChannels: ruleNotify
          .split(',')
          .map((c) => c.trim())
          .filter(Boolean),
      });
      setRules((prev) => [created, ...prev]);
      setRuleName('');
      setRuleMatchValue('');
      onNotify(`Saved routing rule "${created.name}".`);
    } catch {
      onNotify('Could not save routing rule.');
    } finally {
      setSavingRule(false);
    }
  };

  const handleToggleRule = async (rule: AutomationRule) => {
    try {
      await toggleAutomationRule(rule, !rule.enabled);
      setRules((prev) => prev.map((r) => (r.id === rule.id ? { ...r, enabled: !r.enabled } : r)));
    } catch {
      onNotify('Could not toggle rule.');
    }
  };

  const handleDeleteRule = async (ruleId: string) => {
    try {
      await deleteAutomationRule(ruleId);
      setRules((prev) => prev.filter((r) => r.id !== ruleId));
      onNotify('Routing rule deleted.');
    } catch {
      onNotify('Could not delete rule.');
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (settings.webhookUrl.trim() && !settings.webhookUrl.trim().startsWith('https://')) {
      onNotify('Webhook URL must start with https://');
      return;
    }
    setSavingSettings(true);
    try {
      await saveAutomationSettings(settings);
      onNotify('Automation, backup & webhook settings saved.');
    } catch {
      onNotify('Could not save settings.');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleTestWebhook = async () => {
    if (!settings.webhookUrl.trim().startsWith('https://')) {
      onNotify('Enter a valid HTTPS webhook URL first.');
      return;
    }
    setTestingWebhook(true);
    try {
      const res = await testAlertWebhook({
        webhookUrl: settings.webhookUrl.trim(),
        eventType: 'kinoframe_test_alert',
        message: 'KinoFrame automation alert routing test succeeded.',
      });
      onNotify(res.ok ? `Webhook delivered (HTTP ${res.status}).` : `Webhook responded HTTP ${res.status}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Webhook test failed.');
    } finally {
      setTestingWebhook(false);
    }
  };

  const handleExportJobsCsv = () => {
    if (jobs.length === 0) {
      onNotify('No classification workflow logs to export.');
      return;
    }
    downloadCsv(
      `kinoframe-workflow-logs-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        'Job ID',
        'Source',
        'Original Filename',
        'New Filename',
        'Category',
        'Target Folder',
        'Status',
        'Confidence',
        'Sensitivity',
        'Backup Required',
        'Backup Verified',
        'Sender',
        'Reason',
      ],
      jobs.map((j) => [
        j.id,
        j.source,
        j.originalFilename,
        j.newFilename,
        j.category,
        j.targetFolder,
        j.status,
        String(j.confidence),
        j.sensitivity,
        String(j.backupRequired),
        String(j.backupVerified),
        j.sender,
        j.reason,
      ])
    );
    onNotify(`Exported ${jobs.length} workflow log rows to CSV.`);
  };

  if (loading) {
    return (
      <div className="py-16 flex items-center justify-center gap-2 text-sm text-zinc-500">
        <Loader2 className="w-4 h-4 animate-spin" />
        Loading AI automation console...
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Integrity Reminder Banner */}
      {integrityOverdue && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-900 dark:text-amber-200">
          <div className="flex items-start gap-2">
            <Clock className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <span className="font-semibold">Scheduled integrity check reminder:</span>{' '}
              {settings.lastIntegrityCheckMs
                ? `Last check was ${formatTimeAgo(settings.lastIntegrityCheckMs)} (interval: every ${settings.integrityReminderDays} days).`
                : `No scheduled check recorded yet (interval: every ${settings.integrityReminderDays} days).`}
            </div>
          </div>
          <button
            type="button"
            onClick={onJumpToStorage}
            className="h-8 px-3 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold cursor-pointer shrink-0"
          >
            Open Storage & Integrity
          </button>
        </div>
      )}

      {/* Strict JSON AI File Classifier */}
      <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141418] p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-zinc-950 dark:text-zinc-50 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#e11d48]" />
              AI File Classifier (Strict JSON Routing)
            </h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              Evaluates incoming file events against your enabled rules and classifies them into Invoices, Contracts, Media, Reports, Personal, Archive, or Needs_Review.
            </p>
          </div>
          <span
            className={`text-[11px] font-semibold px-2.5 py-1 rounded-lg ${
              aiStatus?.configured
                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
            }`}
          >
            {aiStatus?.configured ? `Gemini Ready (${aiStatus.model})` : 'API Key Not Attached'}
          </span>
        </div>

        <form onSubmit={(e) => void handleClassify(e)} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
          <div>
            <label className="block font-medium text-zinc-600 dark:text-zinc-400 mb-1">Source</label>
            <select
              value={evSource}
              onChange={(e) => setEvSource(e.target.value)}
              className="w-full h-9 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100"
            >
              <option value="gmail">Gmail</option>
              <option value="whatsapp">WhatsApp / Telegram</option>
              <option value="google_forms">Google Forms</option>
              <option value="slack">Slack</option>
              <option value="local_upload">Local / Device Upload</option>
            </select>
          </div>
          <div>
            <label className="block font-medium text-zinc-600 dark:text-zinc-400 mb-1">Filename</label>
            <input
              type="text"
              value={evFilename}
              onChange={(e) => setEvFilename(e.target.value)}
              placeholder="scan_dec_invoice_042.pdf"
              required
              className="w-full h-9 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100"
            />
          </div>
          <div>
            <label className="block font-medium text-zinc-600 dark:text-zinc-400 mb-1">MIME Type</label>
            <input
              type="text"
              value={evMime}
              onChange={(e) => setEvMime(e.target.value)}
              placeholder="application/pdf"
              className="w-full h-9 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100"
            />
          </div>
          <div>
            <label className="block font-medium text-zinc-600 dark:text-zinc-400 mb-1">Sender</label>
            <input
              type="text"
              value={evSender}
              onChange={(e) => setEvSender(e.target.value)}
              placeholder="billing@vendor.com"
              className="w-full h-9 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block font-medium text-zinc-600 dark:text-zinc-400 mb-1">Summary / OCR Preview</label>
            <div className="flex gap-2">
              <input
                type="text"
                value={evSummary}
                onChange={(e) => setEvSummary(e.target.value)}
                placeholder="Monthly hosting bill for December 2026 totaling $149"
                className="flex-1 h-9 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100"
              />
              <button
                type="submit"
                disabled={classifying}
                className="h-9 px-4 rounded-lg bg-[#e11d48] hover:bg-[#be123c] text-white font-semibold disabled:opacity-50 flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                {classifying ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                Classify
              </button>
            </div>
          </div>
        </form>

        {classifyError && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            {classifyError}
          </div>
        )}

        {lastResult && (
          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 overflow-hidden">
            <div className="px-3.5 py-2 bg-zinc-50 dark:bg-zinc-900/80 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between text-xs">
              <span className="font-semibold text-zinc-700 dark:text-zinc-200">
                Strict JSON Output {lastResult.matched_rule ? `· Matched "${lastResult.matched_rule}"` : ''}
              </span>
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard.writeText(JSON.stringify(lastResult, null, 2));
                  onNotify('Classification JSON copied.');
                }}
                className="text-[#e11d48] font-medium hover:underline flex items-center gap-1 cursor-pointer"
              >
                <Copy className="w-3 h-3" />
                Copy JSON
              </button>
            </div>
            <pre className="p-3 text-[11px] font-mono text-zinc-700 dark:text-zinc-300 overflow-x-auto bg-white dark:bg-[#0d0d10]">
              {JSON.stringify(
                {
                  category: lastResult.category,
                  target_folder: lastResult.target_folder,
                  new_filename: lastResult.new_filename,
                  backup_required: lastResult.backup_required,
                  notify_channels: lastResult.notify_channels,
                  needs_human_approval: lastResult.needs_human_approval,
                  reason: lastResult.reason,
                },
                null,
                2
              )}
            </pre>
          </div>
        )}
      </div>

      {/* Human Approval Queue */}
      <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141418] p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">
              Human Approval Queue ({pendingReviewJobs.length} pending)
            </h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Low-confidence, PII, or financial uploads pause here for explicit admin approval before final routing.
            </p>
          </div>
          <button
            type="button"
            onClick={handleExportJobsCsv}
            className="h-8 px-3 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export workflow CSV
          </button>
        </div>

        {pendingReviewJobs.length === 0 ? (
          <div className="py-8 text-center text-xs text-zinc-500 dark:text-zinc-400">
            Approval queue is clear. Sensitive or low-confidence classifications will appear here automatically.
          </div>
        ) : (
          <div className="divide-y divide-zinc-200/70 dark:divide-zinc-800/70 rounded-xl border border-zinc-200 dark:border-zinc-800">
            {pendingReviewJobs.map((job) => (
              <div
                key={job.id}
                className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
              >
                <div className="min-w-0 space-y-1">
                  <div className="font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                    {job.newFilename}{' '}
                    <span className="text-amber-600 dark:text-amber-400 font-mono font-medium">
                      ({job.category} · {Math.round(job.confidence * 100)}%)
                    </span>
                  </div>
                  <div className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                    {job.targetFolder} · Sensitivity: {job.sensitivity} · Source: {job.source}
                  </div>
                  <div className="text-[11px] text-zinc-600 dark:text-zinc-300">{job.reason}</div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={busyJobId === job.id}
                    onClick={() => void handleReviewJob(job, 'approved')}
                    className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold disabled:opacity-50 flex items-center gap-1 cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Approve
                  </button>
                  <button
                    type="button"
                    disabled={busyJobId === job.id}
                    onClick={() => void handleReviewJob(job, 'rejected')}
                    className="h-8 px-3 rounded-lg bg-rose-600/12 text-rose-600 dark:text-rose-400 hover:bg-rose-600 hover:text-white font-semibold disabled:opacity-50 flex items-center gap-1 cursor-pointer"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Smart Rename & Folder Routing Rules Manager */}
      <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141418] p-5 space-y-4">
        <div className="flex items-center gap-2 text-sm font-semibold text-zinc-950 dark:text-zinc-50">
          <FolderGit2 className="w-4 h-4 text-[#e11d48]" />
          Smart Rename & Folder Routing Rules
        </div>

        <form onSubmit={(e) => void handleAddRule(e)} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <input
            type="text"
            value={ruleName}
            onChange={(e) => setRuleName(e.target.value)}
            placeholder="Rule name (e.g., Vendor Invoices)"
            className="h-9 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100"
          />
          <select
            value={ruleMatchType}
            onChange={(e) => setRuleMatchType(e.target.value as RuleMatchType)}
            className="h-9 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100"
          >
            <option value="keyword">Keyword contains</option>
            <option value="sender_contains">Sender contains</option>
            <option value="extension">File extension</option>
            <option value="mime_prefix">MIME prefix</option>
            <option value="source">Source app</option>
          </select>
          <input
            type="text"
            value={ruleMatchValue}
            onChange={(e) => setRuleMatchValue(e.target.value)}
            placeholder="Match value (e.g., invoice or pdf)"
            className="h-9 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100"
          />
          <select
            value={ruleCategory}
            onChange={(e) => setRuleCategory(e.target.value as ClassificationCategory)}
            className="h-9 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100"
          >
            {CLASSIFICATION_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <input
            type="text"
            value={ruleFolder}
            onChange={(e) => setRuleFolder(e.target.value)}
            placeholder="/Invoices/2026"
            className="h-9 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 font-mono text-zinc-900 dark:text-zinc-100"
          />
          <input
            type="text"
            value={ruleRenameTpl}
            onChange={(e) => setRuleRenameTpl(e.target.value)}
            placeholder="YYYY-MM-DD_<Category>_<ShortSlug>.<ext>"
            className="h-9 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 font-mono text-zinc-900 dark:text-zinc-100"
          />
          <input
            type="text"
            value={ruleNotify}
            onChange={(e) => setRuleNotify(e.target.value)}
            placeholder="Notify: slack, email"
            className="h-9 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100"
          />
          <button
            type="submit"
            disabled={savingRule}
            className="h-9 px-3 rounded-lg bg-zinc-950 dark:bg-zinc-100 text-white dark:text-zinc-950 font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Plus className="w-3.5 h-3.5" />
            Add rule
          </button>
          <div className="sm:col-span-2 lg:col-span-4 flex flex-wrap items-center gap-4 text-[11px] text-zinc-600 dark:text-zinc-400">
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={ruleBackup}
                onChange={(e) => setRuleBackup(e.target.checked)}
                className="accent-[#e11d48]"
              />
              Require durable backup copy
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={ruleApproval}
                onChange={(e) => setRuleApproval(e.target.checked)}
                className="accent-[#e11d48]"
              />
              Always require human approval
            </label>
          </div>
        </form>

        {rules.length > 0 && (
          <div className="divide-y divide-zinc-200/70 dark:divide-zinc-800/70 rounded-xl border border-zinc-200 dark:border-zinc-800 text-xs">
            {rules.map((r) => (
              <div key={r.id} className="p-3 flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-semibold text-zinc-900 dark:text-zinc-100">
                    {r.name}{' '}
                    <span className="font-mono text-[11px] text-zinc-500">
                      [{r.matchType}: {r.matchValue}] → {r.targetFolder}
                    </span>
                  </div>
                  <div className="text-[11px] text-zinc-500">
                    Category: {r.category} · {r.backupRequired ? 'Backup ON' : 'No backup'} ·{' '}
                    {r.requireApproval ? 'Approval required' : 'Auto-route'} · Notify:{' '}
                    {r.notifyChannels.join(', ') || 'none'}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleToggleRule(r)}
                    className={`h-7 px-2.5 rounded-lg font-semibold cursor-pointer ${
                      r.enabled
                        ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                        : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-500'
                    }`}
                  >
                    {r.enabled ? 'Enabled' : 'Paused'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteRule(r.id)}
                    aria-label={`Delete ${r.name}`}
                    className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-600 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Backup Verification, Webhook Alerts & Scheduled Integrity Reminders */}
      <form
        onSubmit={(e) => void handleSaveSettings(e)}
        className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141418] p-5 space-y-4 text-xs"
      >
        <div className="flex items-center gap-2 text-sm font-semibold text-zinc-950 dark:text-zinc-50">
          <Bell className="w-4 h-4 text-[#e11d48]" />
          Backup Verification, Webhook Alerts & Integrity Reminders
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <div className="lg:col-span-2">
            <label className="block font-medium text-zinc-600 dark:text-zinc-400 mb-1">
              HTTPS Webhook Alert URL (Slack / Discord / n8n / Make)
            </label>
            <input
              type="url"
              value={settings.webhookUrl}
              onChange={(e) => setSettings((s) => ({ ...s, webhookUrl: e.target.value }))}
              placeholder="https://hooks.slack.com/services/..."
              className="w-full h-9 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 font-mono text-zinc-900 dark:text-zinc-100"
            />
          </div>
          <div>
            <label className="block font-medium text-zinc-600 dark:text-zinc-400 mb-1">
              Integrity Check Reminder Interval
            </label>
            <select
              value={settings.integrityReminderDays}
              onChange={(e) =>
                setSettings((s) => ({ ...s, integrityReminderDays: Number(e.target.value) }))
              }
              className="w-full h-9 px-3 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100"
            >
              <option value={1}>Every day</option>
              <option value={3}>Every 3 days</option>
              <option value={7}>Every 7 days (recommended)</option>
              <option value={14}>Every 14 days</option>
              <option value={30}>Every 30 days</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-5 text-zinc-700 dark:text-zinc-300">
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.webhookEnabled}
              onChange={(e) => setSettings((s) => ({ ...s, webhookEnabled: e.target.checked }))}
              className="accent-[#e11d48]"
            />
            Enable webhook alerts
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.autoBackupVerify}
              onChange={(e) => setSettings((s) => ({ ...s, autoBackupVerify: e.target.checked }))}
              className="accent-[#e11d48]"
            />
            Auto-verify backup status after routing
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="submit"
            disabled={savingSettings}
            className="h-9 px-4 rounded-xl bg-zinc-950 dark:bg-zinc-100 text-white dark:text-zinc-950 font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            {savingSettings ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ShieldCheck className="w-3.5 h-3.5" />}
            Save automation settings
          </button>
          <button
            type="button"
            disabled={testingWebhook || !settings.webhookUrl.trim()}
            onClick={() => void handleTestWebhook()}
            className="h-9 px-4 rounded-xl border border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
          >
            {testingWebhook ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
            Send test alert
          </button>
        </div>
      </form>

      {/* Recent Workflow Classification History */}
      {jobs.length > 0 && (
        <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#141418] p-5 space-y-3">
          <div className="flex items-center justify-between text-sm font-semibold text-zinc-950 dark:text-zinc-50">
            <span>Recent Workflow History</span>
            <span className="text-xs font-mono-num text-zinc-500">{jobs.length} records</span>
          </div>
          <div className="overflow-x-auto rounded-xl border border-zinc-200 dark:border-zinc-800">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-zinc-50 dark:bg-zinc-900/80 border-b border-zinc-200 dark:border-zinc-800 text-[11px] uppercase tracking-wider text-zinc-500">
                  <th className="py-2 px-3 font-semibold">When</th>
                  <th className="py-2 px-3 font-semibold">New Filename</th>
                  <th className="py-2 px-3 font-semibold">Category</th>
                  <th className="py-2 px-3 font-semibold">Status</th>
                  <th className="py-2 px-3 font-semibold">Backup</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200/70 dark:divide-zinc-800/70">
                {jobs.slice(0, 20).map((j) => (
                  <tr key={j.id}>
                    <td className="py-2 px-3 whitespace-nowrap text-zinc-500">{formatTimeAgo(j.createdAtMs)}</td>
                    <td className="py-2 px-3 font-mono text-zinc-800 dark:text-zinc-200 max-w-[260px] truncate">{j.newFilename}</td>
                    <td className="py-2 px-3 text-zinc-600 dark:text-zinc-400">{j.category}</td>
                    <td className="py-2 px-3 font-semibold uppercase text-[11px]">
                      <span
                        className={
                          j.status === 'approved' || j.status === 'auto_routed'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : j.status === 'rejected'
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-amber-600 dark:text-amber-400'
                        }
                      >
                        {j.status.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="py-2 px-3 text-zinc-500">
                      {j.backupVerified ? 'Verified' : j.backupRequired ? 'Pending' : 'Optional'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

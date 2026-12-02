import React, { useEffect, useState, useCallback } from 'react';
import {
  AlertTriangle,
  Flame,
  HeartPulse,
  ShieldAlert,
  Bandage,
  PhoneCall,
  Phone,
  MessageSquare,
  MapPin,
  X,
  CheckCircle2,
  AlertCircle,
  Loader2,
} from 'lucide-react';
import {
  EmergencyScenario,
  EmergencyDispatchPlan,
  EmergencyActionStatus,
  dispatchEmergencyPlan,
} from '../services/emergencyRoutingService.js';
import { PatientContext } from '../../../services/patientContextService.js';

interface EmergencyResponseModalProps {
  isOpen: boolean;
  onClose: () => void;
  patientId: string;
  patientName?: string;
  initialScenario?: EmergencyScenario | null;
  initialDetails?: string;
  initialHasInjury?: boolean;
  patientContext?: PatientContext;
}

const SCENARIO_CARDS: {
  scenario: EmergencyScenario;
  title: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
  tone: string;
}[] = [
  {
    scenario: 'fire',
    title: 'Fire / Smoke',
    subtitle: 'Fire service (112) + Ambulance (108) + Caregiver',
    icon: Flame,
    tone: 'border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-900 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-100',
  },
  {
    scenario: 'serious_medical',
    title: 'Medical Emergency',
    subtitle: 'Ambulance (108) + Emergency (112) + Caregiver',
    icon: HeartPulse,
    tone: 'border-red-300 bg-red-50 hover:bg-red-100 text-red-900 dark:border-red-800 dark:bg-red-950/50 dark:text-red-100',
  },
  {
    scenario: 'crime_threat',
    title: 'Crime / Unsafe',
    subtitle: 'Police / Emergency (112) + Caregiver',
    icon: ShieldAlert,
    tone: 'border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-950 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-100',
  },
  {
    scenario: 'minor_injury',
    title: 'Minor Injury',
    subtitle: 'Alert Caregiver + Optional Ambulance',
    icon: Bandage,
    tone: 'border-orange-200 bg-orange-50 hover:bg-orange-100 text-orange-950 dark:border-orange-800 dark:bg-orange-950/40 dark:text-orange-100',
  },
  {
    scenario: 'caregiver_assistance',
    title: 'Call Caregiver',
    subtitle: 'Notify & call your linked caregiver',
    icon: PhoneCall,
    tone: 'border-purple-200 bg-purple-50 hover:bg-purple-100 text-purple-950 dark:border-purple-800 dark:bg-purple-950/40 dark:text-purple-100',
  },
];

function statusBadgeClass(status: EmergencyActionStatus): string {
  switch (status) {
    case 'Call initiated through phone dialer':
    case 'Message queued in Saksham':
      return 'bg-emerald-100 text-emerald-900 border-emerald-300 dark:bg-emerald-950/70 dark:text-emerald-200 dark:border-emerald-800';
    case 'Call ready':
    case 'Message prepared':
    case 'Emergency identified':
      return 'bg-amber-100 text-amber-900 border-amber-300 dark:bg-amber-950/70 dark:text-amber-200 dark:border-amber-800';
    case 'Action failed':
      return 'bg-rose-100 text-rose-900 border-rose-300 dark:bg-rose-950/70 dark:text-rose-200 dark:border-rose-800';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700';
  }
}

export const EmergencyResponseModal: React.FC<EmergencyResponseModalProps> = ({
  isOpen,
  onClose,
  patientId,
  patientName,
  initialScenario = null,
  initialDetails = '',
  initialHasInjury = false,
  patientContext,
}) => {
  const [plan, setPlan] = useState<EmergencyDispatchPlan | null>(null);
  const [isDispatching, setIsDispatching] = useState(false);
  const [stepStatuses, setStepStatuses] = useState<Record<string, EmergencyActionStatus>>({});

  const activateScenario = useCallback(
    async (scenario: EmergencyScenario, details: string, hasInjury = false) => {
      setIsDispatching(true);
      try {
        const result = await dispatchEmergencyPlan({
          patientId,
          patientName,
          scenario,
          reportedDetails: details,
          hasInjurySignal: hasInjury,
          context: patientContext,
        });
        setPlan(result);
        const initialStatuses: Record<string, EmergencyActionStatus> = {};
        result.steps.forEach((s) => {
          initialStatuses[s.id] = s.status;
        });
        setStepStatuses(initialStatuses);
      } finally {
        setIsDispatching(false);
      }
    },
    [patientId, patientName, patientContext]
  );

  useEffect(() => {
    if (!isOpen) {
      setPlan(null);
      setStepStatuses({});
      return;
    }
    if (initialScenario) {
      void activateScenario(
        initialScenario,
        initialDetails || `Patient initiated ${initialScenario.replace('_', ' ')} alert`,
        initialHasInjury
      );
    }
  }, [isOpen, initialScenario, initialDetails, initialHasInjury, activateScenario]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sos-modal-title"
      data-testid="emergency-sos-modal"
    >
      <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-lg w-full p-5 sm:p-6 shadow-2xl border-2 border-rose-300 dark:border-rose-800 space-y-4 my-auto">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-rose-100 dark:border-slate-800">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-rose-600 text-white flex items-center justify-center shrink-0 shadow-sm">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="sos-modal-title"
                className="text-base sm:text-lg font-extrabold text-gray-900 dark:text-white leading-tight"
              >
                {plan ? plan.rule.label : 'Emergency & SOS Assistance'}
              </h2>
              <p className="text-xs text-rose-700 dark:text-rose-300 font-medium mt-0.5">
                {plan
                  ? 'Structured escalation & honest status tracking'
                  : 'Choose what you need help with right now'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close SOS Assistance"
            className="p-2 rounded-full text-gray-500 dark:text-slate-400 hover:bg-gray-100 dark:hover:bg-slate-800 transition cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scenario Selector (when opened directly from SOS button) */}
        {!plan && !isDispatching && (
          <div className="space-y-2.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {SCENARIO_CARDS.map((card) => {
                const Icon = card.icon;
                return (
                  <button
                    key={card.scenario}
                    type="button"
                    data-testid={`sos-scenario-${card.scenario}`}
                    onClick={() => activateScenario(card.scenario, `SOS button: ${card.title}`)}
                    className={`p-3.5 rounded-2xl border text-left transition cursor-pointer flex items-start gap-2.5 ${card.tone}`}
                  >
                    <Icon className="w-5 h-5 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <div className="text-xs font-extrabold">{card.title}</div>
                      <div className="text-[11px] opacity-85 leading-snug mt-0.5">
                        {card.subtitle}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
            <div className="pt-1 flex flex-wrap gap-2">
              <a
                href="tel:112"
                className="flex-1 min-w-[140px] py-2.5 px-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5"
              >
                <Phone className="w-4 h-4" />
                <span>Direct Call 112</span>
              </a>
              <a
                href="tel:108"
                className="flex-1 min-w-[140px] py-2.5 px-3 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5"
              >
                <HeartPulse className="w-4 h-4" />
                <span>Ambulance 108</span>
              </a>
            </div>
          </div>
        )}

        {isDispatching && (
          <div className="py-8 flex flex-col items-center justify-center gap-2 text-center">
            <Loader2 className="w-7 h-7 text-rose-600 animate-spin" />
            <p className="text-xs font-bold text-gray-700 dark:text-slate-200">
              Preparing emergency contacts and caregiver alert...
            </p>
          </div>
        )}

        {/* Active Emergency Plan & Honest Statuses */}
        {plan && !isDispatching && (
          <div className="space-y-3.5 max-h-[70vh] overflow-y-auto pr-0.5">
            {/* Safety Guidance */}
            <div className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 space-y-1.5">
              <div className="text-xs font-extrabold text-rose-900 dark:text-rose-200 flex items-center gap-1.5">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>Immediate Safety Steps</span>
              </div>
              <ul className="text-xs text-rose-900 dark:text-rose-100 space-y-1 list-disc pl-4">
                {plan.rule.safetyInstructions.map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ul>
            </div>

            {/* Location Status */}
            <div className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-xs flex items-center gap-2 text-slate-700 dark:text-slate-200">
              <MapPin className="w-4 h-4 text-purple-600 dark:text-purple-400 shrink-0" />
              <span className="font-semibold">Location:</span>
              <span className="truncate">{plan.location.summary}</span>
            </div>

            {/* Action & Delivery Status List */}
            <div className="space-y-2" data-testid="sos-action-steps">
              {plan.steps.map((step) => {
                const currentStatus = stepStatuses[step.id] || step.status;
                return (
                  <div
                    key={step.id}
                    className="p-3 rounded-2xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800/60 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-gray-900 dark:text-white flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                        <span>{step.label}</span>
                      </span>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full border whitespace-nowrap ${statusBadgeClass(
                          currentStatus
                        )}`}
                      >
                        {currentStatus}
                      </span>
                    </div>
                    <p className="text-[11px] text-gray-600 dark:text-slate-300 leading-snug">
                      {step.detail}
                    </p>
                    {step.telHref && (
                      <a
                        href={step.telHref}
                        data-testid={`sos-call-link-${step.id}`}
                        onClick={() =>
                          setStepStatuses((prev) => ({
                            ...prev,
                            [step.id]: 'Call initiated through phone dialer',
                          }))
                        }
                        className="w-full py-2 px-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition"
                      >
                        <Phone className="w-3.5 h-3.5" />
                        <span>{step.label}</span>
                      </a>
                    )}
                    {step.smsHref && (
                      <a
                        href={step.smsHref}
                        onClick={() =>
                          setStepStatuses((prev) => ({
                            ...prev,
                            [step.id]: 'Message prepared',
                          }))
                        }
                        className="w-full py-2 px-3 rounded-xl bg-purple-50 dark:bg-slate-700 hover:bg-purple-100 dark:hover:bg-slate-600 text-purple-900 dark:text-purple-100 border border-purple-200 dark:border-slate-600 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        <span>Open SMS Draft</span>
                      </a>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Manual Ambulance / 112 Escalation for Minor Injury & Caregiver-Only */}
            {plan.rule.allowManualAmbulanceEscalation && (
              <button
                type="button"
                data-testid="sos-escalate-ambulance-btn"
                onClick={() =>
                  activateScenario(
                    'serious_medical',
                    `Escalated from ${plan.rule.label}: ${plan.reportedDetails}`,
                    true
                  )
                }
                className="w-full py-2.5 px-4 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer transition"
              >
                <HeartPulse className="w-4 h-4" />
                <span>Need Urgent Medical Help? Escalate to Ambulance (108 / 112)</span>
              </button>
            )}

            {/* Structured Caregiver Message Preview */}
            <div className="p-3 rounded-xl bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 text-[11px] text-gray-700 dark:text-slate-300">
              <div className="font-bold text-gray-900 dark:text-white mb-1">
                Structured Alert Content:
              </div>
              <p className="leading-relaxed">{plan.structuredMessage}</p>
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPlan(null)}
                className="px-3 py-2 rounded-xl bg-gray-100 dark:bg-slate-800 hover:bg-gray-200 dark:hover:bg-slate-700 text-gray-800 dark:text-slate-200 text-xs font-bold cursor-pointer"
              >
                Switch Scenario
              </button>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-700 text-white text-xs font-bold cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

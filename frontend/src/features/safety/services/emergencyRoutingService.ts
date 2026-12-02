import { NotificationService } from '../../notifications/services/notificationService.js';
import { RelationshipManagementService } from '../../relationships/services/relationshipService.js';
import { getEffectivePatientId } from '../../auth/services/identityService.js';
import { PatientContext } from '../../../services/patientContextService.js';

export type EmergencyScenario =
  | 'fire'
  | 'serious_medical'
  | 'minor_injury'
  | 'crime_threat'
  | 'caregiver_assistance'
  | 'ambiguous_emergency';

export type EmergencyActionStatus =
  | 'Emergency identified'
  | 'Contacting caregiver'
  | 'Call ready'
  | 'Call initiated through phone dialer'
  | 'Message prepared'
  | 'Message queued in Saksham'
  | 'Action failed'
  | 'Assistance not yet confirmed'
  | 'Unavailable (not configured)';

export interface EmergencyRoutingRule {
  scenario: EmergencyScenario;
  label: string;
  severity: 'critical' | 'urgent' | 'care';
  callEmergencyService: boolean;
  emergencyServiceLabel?: string;
  emergencyNumber?: string;
  callAmbulance: boolean;
  ambulanceLabel?: string;
  ambulanceNumber?: string;
  alertCaregiver: boolean;
  safetyInstructions: string[];
  allowManualAmbulanceEscalation: boolean;
}

export interface EmergencyContactsConfig {
  caregiverName: string;
  caregiverRelationship: string;
  caregiverPhone?: string;
  localFireNumber?: string;
  localHospitalNumber?: string;
  nationalEmergencyFallback: '112';
  ambulanceFallback: '108';
}

export interface EmergencyChannelStep {
  id: string;
  label: string;
  status: EmergencyActionStatus;
  detail: string;
  telHref?: string;
  smsHref?: string;
}

export interface EmergencyDispatchPlan {
  id: string;
  scenario: EmergencyScenario;
  rule: EmergencyRoutingRule;
  reportedDetails: string;
  contacts: EmergencyContactsConfig;
  location: {
    available: boolean;
    permitted: boolean;
    summary: string;
  };
  structuredMessage: string;
  steps: EmergencyChannelStep[];
  deduplicated: boolean;
  createdAt: string;
}

export const EMERGENCY_ROUTING_RULES: Record<EmergencyScenario, EmergencyRoutingRule> = {
  fire: {
    scenario: 'fire',
    label: 'Fire / Smoke / Building Danger',
    severity: 'critical',
    callEmergencyService: true,
    emergencyServiceLabel: 'Fire & Emergency Service (112)',
    emergencyNumber: '112',
    callAmbulance: true,
    ambulanceLabel: 'Ambulance (108 / 112)',
    ambulanceNumber: '108',
    alertCaregiver: true,
    safetyInstructions: [
      'Leave the room or building immediately if it is safe to do so.',
      'Do not try to fight the fire or re-enter the building.',
      'Stay low if there is smoke and wait outside in a safe open area.',
    ],
    allowManualAmbulanceEscalation: false,
  },
  serious_medical: {
    scenario: 'serious_medical',
    label: 'Serious Medical Emergency',
    severity: 'critical',
    callEmergencyService: true,
    emergencyServiceLabel: 'National Emergency (112)',
    emergencyNumber: '112',
    callAmbulance: true,
    ambulanceLabel: 'Ambulance (108)',
    ambulanceNumber: '108',
    alertCaregiver: true,
    safetyInstructions: [
      'Sit or lie down in a safe, comfortable position while help is contacted.',
      'Tap the ambulance button below to open your phone dialer immediately.',
      'Keep your phone nearby so your caregiver or responders can reach you.',
    ],
    allowManualAmbulanceEscalation: false,
  },
  minor_injury: {
    scenario: 'minor_injury',
    label: 'Minor Injury / Care Check',
    severity: 'care',
    callEmergencyService: false,
    callAmbulance: false,
    ambulanceLabel: 'Request Ambulance (108)',
    ambulanceNumber: '108',
    alertCaregiver: true,
    safetyInstructions: [
      'Sit calmly and rest. Your caregiver is being alerted with your reported details.',
      'If pain worsens, bleeding continues, or you feel dizzy, tap Request Ambulance immediately.',
    ],
    allowManualAmbulanceEscalation: true,
  },
  crime_threat: {
    scenario: 'crime_threat',
    label: 'Crime / Threat / Unsafe Situation',
    severity: 'critical',
    callEmergencyService: true,
    emergencyServiceLabel: 'Police / Emergency (112)',
    emergencyNumber: '112',
    callAmbulance: false,
    ambulanceLabel: 'Ambulance (108) if injured',
    ambulanceNumber: '108',
    alertCaregiver: true,
    safetyInstructions: [
      'Move to a safe room and lock doors if you can do so safely.',
      'Keep your screen brightness and audio low if staying quiet keeps you safer.',
      'Use the Emergency Call (112) button below when safe to dial.',
    ],
    allowManualAmbulanceEscalation: true,
  },
  caregiver_assistance: {
    scenario: 'caregiver_assistance',
    label: 'Caregiver Assistance',
    severity: 'urgent',
    callEmergencyService: false,
    callAmbulance: false,
    ambulanceLabel: 'Emergency Fallback (112)',
    ambulanceNumber: '112',
    alertCaregiver: true,
    safetyInstructions: [
      'Take a slow, calm breath. We are alerting your linked caregiver.',
      'You can call your caregiver directly below or escalate to 112 if this becomes urgent.',
    ],
    allowManualAmbulanceEscalation: true,
  },
  ambiguous_emergency: {
    scenario: 'ambiguous_emergency',
    label: 'Urgent Safety Check',
    severity: 'urgent',
    callEmergencyService: true,
    emergencyServiceLabel: 'Emergency Escalation (112)',
    emergencyNumber: '112',
    callAmbulance: false,
    ambulanceLabel: 'Ambulance (108)',
    ambulanceNumber: '108',
    alertCaregiver: true,
    safetyInstructions: [
      'Are you safe right now? Please tell me what happened (fire, medical pain, fall, or someone unsafe).',
      'If you are in immediate danger, tap Emergency Escalation (112) below right away.',
    ],
    allowManualAmbulanceEscalation: true,
  },
};

const recentDispatchTimestamps = new Map<string, { timestamp: number; plan: EmergencyDispatchPlan }>();
const DEDUP_WINDOW_MS = 15_000;

export function clearEmergencyCooldownForTests(): void {
  recentDispatchTimestamps.clear();
}

/**
 * Deterministic scenario classifier for emergency and urgent assistance utterances.
 * Never relies on an unrestricted LLM response for routing.
 */
export function classifyEmergencyScenario(
  query: string
): { scenario: EmergencyScenario; hasInjurySignal: boolean; reportedDetails: string } | null {
  const raw = query.trim();
  if (!raw) return null;
  const q = raw.toLowerCase();

  // Historical / negated safeguard (matches ConversationSafetyPolicy conventions)
  if (
    /\b(?:no\s+(?:chest\s+pain|bleeding|fire|smoke|emergency|injury)|(?:don't|do\s+not|didn't|did\s+not)\s+smell\s+smoke|not\s+(?:bleeding|burning|injured|smoking)|years?\s+ago|last\s+year|used\s+to\s+have|remember\s+the\s+smoke\s+from|false\s+alarm|just\s+kidding|test\s+only)\b/i.test(
      q
    )
  ) {
    return null;
  }

  const hasInjurySignal =
    /\b(?:injured|hurt|bleeding|wound|pain|hit\s+me|broken\s+bone|unconscious)\b/i.test(q);

  // Scenario A — Fire / Smoke / Building Danger
  if (
    /\b(?:fire|burning|flames|smell\s+smoke|there\s+is\s+smoke|smoke\s+(?:is\s+)?(?:coming|in|filling|everywhere)|filling\s+with\s+smoke|kitchen\s+is\s+on\s+fire|house\s+is\s+burning|gas\s+leak)\b/i.test(
      q
    ) ||
    /(?:आग\s+लग|आग\s+है|धुआँ|धुआं|जल\s+रहा)/i.test(q)
  ) {
    return { scenario: 'fire', hasInjurySignal, reportedDetails: raw };
  }

  // Scenario D — Crime / Immediate Threat / Unsafe Situation
  if (
    /\b(?:break(?:ing)?\s+in(?:to)?|intruder|burglar|robber|thief|someone\s+is\s+(?:outside|in\s+my\s+house|threatening|chasing|attacking)|threaten(?:ed|ing)?|violence|assault|police|unsafe\s+situation|call\s+police|stalker|attack(?:ed|ing)?)\b/i.test(
      q
    ) ||
    /(?:चोर|घुस\s+आया|हमला|पुलिस|धमकी|खतरा\s+है)/i.test(q)
  ) {
    return { scenario: 'crime_threat', hasInjurySignal, reportedDetails: raw };
  }

  // Scenario B — Serious Medical Emergency
  if (
    /\b(?:ambulance|chest\s+pain|heart\s+attack|stroke|can(?:'t|not)\s+breathe|difficulty\s+breathing|shortness\s+of\s+breath|severe\s+bleeding|bleeding\s+heavily|unconscious|passed\s+out|fainted|seizure|serious\s+fall|fell\s+badly|can(?:'t|not)\s+get\s+up|broken\s+hip|choking)\b/i.test(
      q
    ) ||
    /(?:एम्बुलेंस|सांस\s+नहीं|सीने\s+में\s+दर्द|बेहोश|गंभीर\s+चोट|खून\s+बह\s+रहा)/i.test(q)
  ) {
    return { scenario: 'serious_medical', hasInjurySignal: true, reportedDetails: raw };
  }

  // Scenario C — Minor Injury / Non-Life-Threatening Medical Concern
  if (
    /\b(?:small\s+cut|minor\s+cut|minor\s+bruise|small\s+bruise|mild\s+pain|minor\s+fall|scraped|scrape|little\s+cut|tiny\s+burn|mild\s+ache|stubbed\s+my\s+toe)\b/i.test(
      q
    ) ||
    /(?:छोटी\s+चोट|मामूली\s+चोट|हल्का\s+दर्द|खरोंच)/i.test(q)
  ) {
    return { scenario: 'minor_injury', hasInjurySignal: true, reportedDetails: raw };
  }

  // Scenario E — Explicit SOS / Urgent Help / Caregiver-Only Assistance
  if (
    /\b(?:sos|help\s+me|emergency|call\s+(?:my\s+)?caregiver|call\s+(?:my\s+)?(?:daughter|son|family)|need\s+help\s+now|i(?:'m|\s+am)\s+lost|confused\s+and\s+scared)\b/i.test(
      q
    ) ||
    /(?:बचाओ|मदद\s+करो|आपातकाल|देखभालकर्ता\s+को\s+कॉल)/i.test(q)
  ) {
    return { scenario: 'caregiver_assistance', hasInjurySignal: false, reportedDetails: raw };
  }

  // Ambiguous Urgent Help Triage ("Help, something is wrong", "I need help urgently", "Something bad is happening")
  if (
    /\b(?:something\s+is\s+wrong|need\s+help\s+urgently|urgent\s+help|something\s+bad\s+is\s+happening|i\s+am\s+in\s+trouble)\b/i.test(
      q
    )
  ) {
    return { scenario: 'ambiguous_emergency', hasInjurySignal: false, reportedDetails: raw };
  }

  return null;
}

export async function resolveEmergencyContacts(
  patientId: string,
  context?: PatientContext
): Promise<EmergencyContactsConfig> {
  const effectiveId = getEffectivePatientId({ uid: patientId });
  let primaryCaregiver: { caregiverName?: string; relationshipType?: string } | undefined;
  try {
    const team = await RelationshipManagementService.fetchPatientCareTeam(effectiveId);
    primaryCaregiver = team.connectedCaregivers?.[0];
  } catch {
    primaryCaregiver = undefined;
  }
  const sampleMember = context?.lovedOnes?.sampleMembers?.[0];

  let configuredFire: string | undefined;
  let configuredHospital: string | undefined;
  let configuredCaregiverPhone: string | undefined;

  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(`saksham_emergency_contacts_${effectiveId}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (typeof parsed?.localFireNumber === 'string' && parsed.localFireNumber.trim()) {
          configuredFire = parsed.localFireNumber.trim();
        }
        if (typeof parsed?.localHospitalNumber === 'string' && parsed.localHospitalNumber.trim()) {
          configuredHospital = parsed.localHospitalNumber.trim();
        }
        if (typeof parsed?.caregiverPhone === 'string' && parsed.caregiverPhone.trim()) {
          configuredCaregiverPhone = parsed.caregiverPhone.trim();
        }
      }
    }
  } catch {
    // Ignore storage unavailability
  }

  return {
    caregiverName:
      primaryCaregiver?.caregiverName ||
      sampleMember?.name ||
      'Linked Caregiver',
    caregiverRelationship:
      primaryCaregiver?.relationshipType?.replace(/_/g, ' ') ||
      sampleMember?.relationship ||
      'Primary Caregiver',
    caregiverPhone:
      configuredCaregiverPhone ||
      sampleMember?.phoneNumber ||
      undefined,
    localFireNumber: configuredFire,
    localHospitalNumber: configuredHospital,
    nationalEmergencyFallback: '112',
    ambulanceFallback: '108',
  };
}

export function resolvePermittedLocation(patientId: string): {
  available: boolean;
  permitted: boolean;
  summary: string;
} {
  const effectiveId = getEffectivePatientId({ uid: patientId });
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const consent = window.localStorage.getItem(`saksham_location_consent_${effectiveId}`);
      const isPermitted = consent === 'granted' || consent === 'true';
      const gpsRaw = window.localStorage.getItem(`saksham_patient_last_gps_${effectiveId}`);
      if (isPermitted && gpsRaw) {
        const parsed = JSON.parse(gpsRaw);
        if (typeof parsed?.lat === 'number' && typeof parsed?.lng === 'number') {
          const label = parsed.label ? `${parsed.label} ` : '';
          return {
            available: true,
            permitted: true,
            summary: `${label}(${parsed.lat.toFixed(4)}, ${parsed.lng.toFixed(4)})`,
          };
        }
      }
      if (!isPermitted) {
        return {
          available: false,
          permitted: false,
          summary: 'Location permission not granted',
        };
      }
    }
  } catch {
    // Ignore storage unavailability
  }
  return {
    available: false,
    permitted: false,
    summary: 'Location currently unavailable',
  };
}

export function buildEmergencyAlertMessage(
  scenario: EmergencyScenario,
  reportedDetails: string,
  locationSummary: string
): string {
  const cleanDetails = reportedDetails.trim() || 'No additional details provided';
  switch (scenario) {
    case 'fire':
      return `EMERGENCY ALERT: The patient reported a fire at their location. Emergency/fire-service assistance and ambulance contact are being initiated. Please contact the patient immediately. Location: ${locationSummary}.`;
    case 'serious_medical':
      return `EMERGENCY ALERT: The patient reported a serious medical emergency. Ambulance/emergency contact is being initiated. Please contact the patient immediately. Details: ${cleanDetails}. Location: ${locationSummary}.`;
    case 'minor_injury':
      return `CARE ALERT: The patient reported a minor injury and requested assistance. Please contact them. Reported details: ${cleanDetails}.`;
    case 'crime_threat':
      return `EMERGENCY ALERT: The patient reported a threat or unsafe situation. Police/emergency contact is being initiated. Please contact the patient if it is safe to do so. Location: ${locationSummary}.`;
    case 'caregiver_assistance':
      return `CARE ALERT: The patient requested caregiver assistance. Please check in with them. Details: ${cleanDetails}. Location: ${locationSummary}.`;
    case 'ambiguous_emergency':
    default:
      return `URGENT SAFETY CHECK: The patient reported an unspecified urgent concern ("${cleanDetails}"). Emergency escalation (112) is available. Please contact the patient immediately. Location: ${locationSummary}.`;
  }
}

export async function dispatchEmergencyPlan(params: {
  patientId: string;
  patientName?: string;
  scenario: EmergencyScenario;
  reportedDetails: string;
  hasInjurySignal?: boolean;
  context?: PatientContext;
}): Promise<EmergencyDispatchPlan> {
  const effectiveId = getEffectivePatientId({ uid: params.patientId });
  const rule = { ...EMERGENCY_ROUTING_RULES[params.scenario] };

  // Crime with injury also enables ambulance escalation
  if (params.scenario === 'crime_threat' && params.hasInjurySignal) {
    rule.callAmbulance = true;
  }

  const dedupKey = `${effectiveId}:${params.scenario}`;
  const existing = recentDispatchTimestamps.get(dedupKey);
  if (existing && Date.now() - existing.timestamp < DEDUP_WINDOW_MS) {
    return { ...existing.plan, deduplicated: true };
  }

  const contacts = await resolveEmergencyContacts(effectiveId, params.context);
  const location = resolvePermittedLocation(effectiveId);
  const structuredMessage = buildEmergencyAlertMessage(
    params.scenario,
    params.reportedDetails,
    location.summary
  );

  const steps: EmergencyChannelStep[] = [
    {
      id: 'identified',
      label: rule.label,
      status: 'Emergency identified',
      detail: `Classified as ${rule.label}.`,
    },
  ];

  // Emergency service (Fire / Police / National 112)
  if (rule.callEmergencyService) {
    const number =
      params.scenario === 'fire' && contacts.localFireNumber
        ? contacts.localFireNumber
        : rule.emergencyNumber || contacts.nationalEmergencyFallback;
    steps.push({
      id: 'emergency-service',
      label: rule.emergencyServiceLabel || `Emergency (${number})`,
      status: 'Call ready',
      detail: `Tap Call ${number} to open your phone dialer. Opening a dialer link does not confirm dispatch.`,
      telHref: `tel:${number}`,
    });
  }

  // Ambulance (108 / configured hospital / 112 fallback)
  if (rule.callAmbulance) {
    const ambNumber = contacts.localHospitalNumber || rule.ambulanceNumber || contacts.ambulanceFallback;
    steps.push({
      id: 'ambulance',
      label: rule.ambulanceLabel || `Ambulance (${ambNumber})`,
      status: 'Call ready',
      detail: `Tap Call ${ambNumber} to open your phone dialer (112 fallback available).`,
      telHref: `tel:${ambNumber}`,
    });
  }

  // Caregiver In-App Notification + Phone + Honest SMS Status
  if (rule.alertCaregiver) {
    let notifStatus: EmergencyActionStatus = 'Message queued in Saksham';
    let notifDetail = `In-app alert queued for ${contacts.caregiverName} (${contacts.caregiverRelationship}).`;
    try {
      await NotificationService.createNotification({
        patientId: effectiveId,
        recipientRole: 'caregiver',
        type: 'EMERGENCY_ALERT',
        title: `${rule.label} — ${params.patientName || 'Patient'}`,
        message: structuredMessage,
        actionUrl: '/caregiver',
        senderUid: effectiveId,
        senderName: params.patientName || 'Patient',
        senderRole: 'patient',
        bypassDedup: true,
      });
    } catch {
      notifStatus = 'Action failed';
      notifDetail = 'Could not queue in-app caregiver alert. Please use the phone dialer below.';
    }

    steps.push({
      id: 'caregiver-notif',
      label: `In-App Alert → ${contacts.caregiverName}`,
      status: notifStatus,
      detail: notifDetail,
    });

    if (contacts.caregiverPhone) {
      const cleanPhone = contacts.caregiverPhone.replace(/\s+/g, '');
      steps.push({
        id: 'caregiver-call',
        label: `Call ${contacts.caregiverName}`,
        status: 'Call ready',
        detail: `Tap to dial ${contacts.caregiverPhone}.`,
        telHref: `tel:${cleanPhone}`,
      });
      steps.push({
        id: 'caregiver-sms',
        label: 'SMS / Text Alert',
        status: 'Message prepared',
        detail: 'No paid SMS gateway is configured. Tap to open your device SMS draft.',
        smsHref: `sms:${cleanPhone}?body=${encodeURIComponent(structuredMessage)}`,
      });
    } else {
      steps.push({
        id: 'caregiver-phone-missing',
        label: 'Caregiver Phone / SMS',
        status: 'Unavailable (not configured)',
        detail: 'No caregiver phone number is configured. In-app alert was queued.',
      });
    }
  }

  const plan: EmergencyDispatchPlan = {
    id: `sos-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    scenario: params.scenario,
    rule,
    reportedDetails: params.reportedDetails,
    contacts,
    location,
    structuredMessage,
    steps,
    deduplicated: false,
    createdAt: new Date().toISOString(),
  };

  recentDispatchTimestamps.set(dedupKey, { timestamp: Date.now(), plan });
  return plan;
}

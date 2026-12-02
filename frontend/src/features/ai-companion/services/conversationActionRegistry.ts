/**
 * SAKSHAM — MILESTONE 7.3.2: RELIABLE ASYNCHRONOUS CONVERSATION ACTION REGISTRY
 * Coordinates Class 1, 2, 3 and 4 actions.
 * Enforces explicit confirmations with 2-minute execution-time TTL.
 * Completely asynchronous commit pipeline awaiting underlying persistence promises.
 * Local-first truthful status tracking: saved_locally | synced_cloud | failed | expired | duplicate_ignored.
 * 100% Spark Free Plan compliant.
 */

import { ActionExecutionResult, PendingConfirmation } from '../types/conversation.types.js';
import { RoutineService } from '../../routines/services/routineService.js';
import { NotesService } from '../../notes/services/notesService.js';
import { CalendarService } from '../../calendar/services/calendarService.js';
import { isGuestPatient, getEffectivePatientId } from '../../auth/services/identityService.js';
import { RelationshipManagementService } from '../../relationships/services/relationshipService.js';
import { NotificationService } from '../../notifications/services/notificationService.js';
import { EntityExtractor } from './entityExtractor.js';

export class ConversationActionRegistry {
  private static pendingMap: Map<string, PendingConfirmation> = new Map();
  private static executingSet: Set<string> = new Set();

  /**
   * Registers a pending consequential action requiring explicit patient confirmation.
   * Auto-expires after 2 minutes (120,000ms).
   */
  public static createPendingConfirmation(
    patientId: string,
    actionType: PendingConfirmation['actionType'],
    title: string,
    details: Record<string, any>,
    proposalText: string
  ): PendingConfirmation {
    const id = `confirm-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
    const pending: PendingConfirmation = {
      id,
      patientId,
      actionType,
      title,
      details,
      proposalText,
      createdAt: Date.now(),
      expiresAt: Date.now() + 120_000, // 2 minutes
    };

    this.pendingMap.set(patientId, pending);
    return pending;
  }

  /**
   * Retrieves active pending confirmation for patient, filtering out expired ones.
   */
  public static getActivePendingConfirmation(patientId: string): PendingConfirmation | null {
    const pending = this.pendingMap.get(patientId);
    if (!pending) return null;

    if (Date.now() > pending.expiresAt) {
      this.pendingMap.delete(patientId);
      return null;
    }

    return pending;
  }

  /**
   * Cancels any pending confirmation for the patient without making changes.
   */
  public static cancelPendingConfirmation(patientId: string): boolean {
    if (this.pendingMap.has(patientId)) {
      this.pendingMap.delete(patientId);
      return true;
    }
    return false;
  }

  /**
   * Clears all pending confirmations and execution locks (for testing and teardown).
   */
  public static clearAll(): void {
    this.pendingMap.clear();
    this.executingSet.clear();
  }

  /**
   * Commits the pending consequential change to actual data services.
   * Truly asynchronous: awaits underlying service promises, catches rejections,
   * prevents double-execution races, enforces execution-time TTL, and validates UID ownership.
   */
  public static async executePendingConfirmation(
    patientId: string,
    pendingId?: string,
    authUid?: string
  ): Promise<ActionExecutionResult> {
    // Re-entrancy & race-condition lock for in-flight executions
    if (pendingId && this.executingSet.has(pendingId)) {
      return {
        success: false,
        status: 'duplicate_ignored',
        message: 'Action is already currently being committed.',
        speechHi: 'यह क्रिया पहले से सहेजी जा रही है।',
        speechEn: 'This action is already being processed. Please hold on a moment.',
        speechByLang: {
          en: 'This action is already being processed. Please hold on a moment.',
          hi: 'यह क्रिया पहले से सहेजी जा रही है।',
          mr: 'ही कृती आधीच जतन केली जात आहे. कृपया एक क्षण थांबा.',
          bn: 'এই কাজটি ইতিমধ্যেই সংরক্ষণ করা হচ্ছে। অনুগ্রহ করে একটু অপেক্ষা করুন।',
          ta: 'இந்தச் செயல் ஏற்கனவே சேமிக்கப்படுகிறது. சிறிது நேரம் பொறுத்திருக்கவும்.',
          te: 'ఈ చర్య ఇప్పటికే సేవ్ చేయబడుతోంది. దయచేసి కొద్దిసేపు ఆగండి.',
          kn: 'ಈ ಕ್ರಿಯೆಯನ್ನು ಈಗಾಗಲೇ ಉಳಿಸಲಾಗುತ್ತಿದೆ. ದಯವಿಟ್ಟು ಸ್ವಲ್ಪ ಸಮಯ ಕಾಯಿರಿ.',
        },
      };
    }

    const pending = this.pendingMap.get(patientId);

    if (!pending || (pendingId && pending.id !== pendingId)) {
      return {
        success: false,
        status: 'expired',
        message: 'No active confirmation found or action expired.',
        speechHi: 'पुष्टि करने के लिए कोई सक्रिय अनुरोध नहीं मिला या समय समाप्त हो गया।',
        speechEn: 'I could not find an active pending action to confirm, or the confirmation has expired.',
        speechByLang: {
          en: 'I could not find an active pending action to confirm, or the confirmation has expired.',
          hi: 'पुष्टि करने के लिए कोई सक्रिय अनुरोध नहीं मिला या समय समाप्त हो गया।',
          mr: 'पुष्टी करण्यासाठी कोणतीही प्रलंबित विनंती सापडली नाही किंवा वेळ संपली आहे.',
          bn: 'নিশ্চিত করার জন্য কোনো সক্রিয় অনুরোধ পাওয়া যায়নি বা সময় শেষ হয়ে গেছে।',
          ta: 'உறுதிப்படுத்த எந்த நிலுவைச் செயலும் இல்லை அல்லது நேரம் முடிந்துவிட்டது.',
          te: 'నిర్ధారించడానికి చురుకైన అభ్యర్థన ఏదీ కనుగొనబడలేదు లేదా గడువు ముగిసింది.',
          kn: 'ಖಚಿತಪಡಿಸಲು ಯಾವುದೇ ಬಾಕಿ ವಿನಂತಿ ಕಂಡುಬಂದಿಲ್ಲ ಅಥವಾ ಸಮಯ ಮೀರಿದೆ.',
        },
      };
    }

    // UID Ownership re-verification
    if (authUid && pending.patientId && authUid !== pending.patientId && !isGuestPatient(pending.patientId)) {
      this.pendingMap.delete(patientId);
      return {
        success: false,
        status: 'permission_denied',
        message: 'Authenticated account mismatch.',
        speechHi: 'खाता सुरक्षा कारणों से यह क्रिया अस्वीकृत कर दी गई।',
        speechEn: 'For your security, this action cannot be confirmed across different accounts.',
        speechByLang: {
          en: 'For your security, this action cannot be confirmed across different accounts.',
          hi: 'खाता सुरक्षा कारणों से यह क्रिया अस्वीकृत कर दी गई।',
          mr: 'खात्याच्या सुरक्षिततेसाठी ही कृती वेगळ्या खात्यातून पुष्टी करता येत नाही.',
          bn: 'অ্যাকাউন্টের নিরাপত্তার জন্য ভিন্ন অ্যাকাউন্ট থেকে এই কাজটি নিশ্চিত করা যাবে না।',
          ta: 'உங்கள் பாதுகாப்பிற்காக வெவ்வேறு கணக்குகளிலிருந்து இந்தச் செயலை உறுதிப்படுத்த முடியாது.',
          te: 'మీ భద్రత కోసం, వేర్వేరు ఖాతాల నుండి ఈ చర్యను నిర్ధారించలేము.',
          kn: 'ನಿಮ್ಮ ಸುರಕ್ಷತೆಗಾಗಿ, ಬೇರೆ ಖಾತೆಗಳಿಂದ ಈ ಕ್ರಿಯೆಯನ್ನು ದೃಢೀಕರಿಸಲು ಸಾಧ್ಯವಿಲ್ಲ.',
        },
      };
    }

    // Execution-time TTL check (2 minutes)
    if (Date.now() > pending.expiresAt) {
      this.pendingMap.delete(patientId);
      return {
        success: false,
        status: 'expired',
        message: 'Confirmation expired.',
        speechHi: 'कार्रवाई की समय सीमा समाप्त हो गई है। कृपया दोबारा बताएं।',
        speechEn: 'That confirmation has expired for your safety. Please let me know what you would like to do again.',
        speechByLang: {
          en: 'That confirmation has expired for your safety. Please let me know what you would like to do again.',
          hi: 'कार्रवाई की समय सीमा समाप्त हो गई है। कृपया दोबारा बताएं।',
          mr: 'तुमच्या सुरक्षिततेसाठी या पुष्टीची वेळ संपली आहे. कृपया पुन्हा सांगा.',
          bn: 'আপনার নিরাপত্তার জন্য নিশ্চিতকরণের সময় শেষ হয়ে গেছে। অনুগ্রহ করে আবার বলুন।',
          ta: 'உங்கள் பாதுகாப்பிற்காக உறுதிப்படுத்தல் நேரம் முடிந்துவிட்டது. தயவுசெய்து மீண்டும் கூறவும்.',
          te: 'మీ భద్రత కోసం ఆ నిర్ధారణ గడువు ముగిసింది. దయచేసి మళ్లీ చెప్పండి.',
          kn: 'ನಿಮ್ಮ ಸುರಕ್ಷತೆಗಾಗಿ ದೃಢೀಕರಣದ ಸಮಯ ಮೀರಿದೆ. ದಯವಿಟ್ಟು ಮತ್ತೆ ತಿಳಿಸಿ.',
        },
      };
    }

    // Re-entrancy & race-condition lock
    if (this.executingSet.has(pending.id)) {
      return {
        success: false,
        status: 'duplicate_ignored',
        message: 'Action is already currently being committed.',
        speechHi: 'यह क्रिया पहले से सहेजी जा रही है।',
        speechEn: 'This action is already being processed. Please hold on a moment.',
        speechByLang: {
          en: 'This action is already being processed. Please hold on a moment.',
          hi: 'यह क्रिया पहले से सहेजी जा रही है।',
          mr: 'ही कृती आधीच जतन केली जात आहे. कृपया एक क्षण थांबा.',
          bn: 'এই কাজটি ইতিমধ্যেই সংরক্ষণ করা হচ্ছে। অনুগ্রহ করে একটু অপেক্ষা করুন।',
          ta: 'இந்தச் செயல் ஏற்கனவே சேமிக்கப்படுகிறது. சிறிது நேரம் பொறுத்திருக்கவும்.',
          te: 'ఈ చర్య ఇప్పటికే సేవ్ చేయబడుతోంది. దయచేసి కొద్దిసేపు ఆగండి.',
          kn: 'ಈ ಕ್ರಿಯೆಯನ್ನು ಈಗಾಗಲೇ ಉಳಿಸಲಾಗುತ್ತಿದೆ. ದಯವಿಟ್ಟು ಸ್ವಲ್ಪ ಸಮಯ ಕಾಯಿರಿ.',
        },
      };
    }

    // Immediately remove from pendingMap and acquire lock before awaiting
    this.pendingMap.delete(patientId);
    this.executingSet.add(pending.id);

    try {
      switch (pending.actionType) {
        case 'CREATE_REMINDER':
        case 'CREATE_ROUTINE': {
          const effectivePatientId = getEffectivePatientId({ uid: patientId });
          if (
            authUid &&
            authUid !== patientId &&
            getEffectivePatientId({ uid: authUid }) !== effectivePatientId
          ) {
            return {
              success: false,
              status: 'permission_denied',
              message: 'Unauthorized activity creation attempt blocked.',
              speechHi: 'क्षमा करें, आप केवल अपने स्वयं के खाते में गतिविधि जोड़ सकते हैं।',
              speechEn: 'Sorry, activities can only be created for your own authenticated account.',
            };
          }

          const title = pending.title || 'Gentle Care Activity';
          const time = pending.details.time;
          if (!time) {
            return {
              success: false,
              status: 'failed',
              message: 'Missing scheduled time.',
              speechHi: 'कृपया इस गतिविधि के लिए समय बताएं ताकि मैं इसे सहेज सकूं।',
              speechEn: 'Please specify a time for this activity so I can save it.',
            };
          }

          const scheduledDate = pending.details.scheduledDate || new Date().toISOString().split('T')[0];
          const dateLabel = pending.details.dateLabel || 'today';
          const period = time.toLowerCase().includes('pm')
            ? parseInt(time, 10) >= 6 && parseInt(time, 10) !== 12
              ? 'evening'
              : 'afternoon'
            : 'morning';

          const existingRoutines = RoutineService.getRoutines(effectivePatientId);
          const duplicate = existingRoutines.find(
            (r) =>
              !r.isCompleted &&
              r.title.trim().toLowerCase() === title.trim().toLowerCase() &&
              r.scheduledTime === time &&
              (!r.scheduledDate || r.scheduledDate === scheduledDate)
          );
          if (duplicate) {
            return {
              success: false,
              status: 'duplicate_ignored',
              message: `Activity '${title}' at ${time} already exists.`,
              speechHi: `'${title}' (${time}) पहले से ही आपकी गतिविधियों में जुड़ा हुआ है।`,
              speechEn: `'${title}' at ${time} is already in your activities for ${dateLabel}.`,
            };
          }

          const nowIso = new Date().toISOString();
          const newRoutineId = `routine-asha-${Date.now()}`;
          const locationContext: 'indoor' | 'outdoor' | 'unspecified' =
            pending.details.locationContext ||
            EntityExtractor.extractActivityLocationContext(pending.details.notes || title);

          let authorizedCaregivers: Array<{ caregiverId: string; patientName?: string; relationshipType?: string }> = [];
          let hasDoctor = false;
          let sharingFailed = false;
          try {
            const team = await RelationshipManagementService.fetchPatientCareTeam(effectivePatientId);
            const seenCg = new Set<string>();
            authorizedCaregivers = (team.connectedCaregivers || []).filter((c) => {
              if (!c.caregiverId || seenCg.has(c.caregiverId)) return false;
              const isAllowed =
                c.status === 'active' &&
                (c.permissions?.canReceiveAlerts !== false || c.permissions?.canMonitorActivities !== false);
              if (isAllowed) seenCg.add(c.caregiverId);
              return isAllowed;
            });
            hasDoctor = (team.assignedDoctors || []).some((d) => d.status === 'active');
          } catch {
            sharingFailed = true;
          }
          const hasCaregiver = authorizedCaregivers.length > 0;

          try {
            RoutineService.addRoutine(
              effectivePatientId,
              {
                id: newRoutineId,
                patientId: effectivePatientId,
                title,
                scheduledTime: time,
                scheduledDate,
                category: (pending.details.category as any) || 'activity',
                period: period as any,
                notes: pending.details.notes,
                isCompleted: false,
                status: 'pending',
                enableAssistedRecall: true,
                streakCount: 0,
                createdByRole: 'patient',
                creationMethod: 'asha',
                locationContext,
                createdAt: nowIso,
                updatedAt: nowIso,
                updatedByUid: authUid || effectivePatientId,
                updatedByRole: 'patient',
                sharedWithCaregiver: hasCaregiver && !sharingFailed,
                sharedWithDoctor: hasDoctor && !sharingFailed,
              },
              true
            );
          } catch {
            return {
              success: false,
              status: 'failed',
              message: `Failed to save activity '${title}' to storage.`,
              speechHi: `क्षमा करें, स्टोरेज त्रुटि के कारण '${title}' को आपकी गतिविधियों में सहेजा नहीं जा सका। कृपया पुनः प्रयास करें।`,
              speechEn: `I'm sorry, I couldn't save '${title}' to your activities because saving failed. Please try again.`,
            };
          }

          const patientDisplayName =
            pending.details.patientName || authorizedCaregivers[0]?.patientName || 'Patient';
          const contextSuffix =
            locationContext === 'outdoor'
              ? ' (outside)'
              : locationContext === 'indoor'
              ? ' (at home)'
              : '';

          if (!sharingFailed && hasCaregiver) {
            for (const cg of authorizedCaregivers) {
              try {
                await NotificationService.createNotification({
                  patientId: effectivePatientId,
                  recipientRole: 'caregiver',
                  recipientUid: cg.caregiverId,
                  type: 'ROUTINE_ADDED',
                  title: `New activity planned by ${patientDisplayName}: ${title}`,
                  message: `New activity planned by ${patientDisplayName}: ${title}${contextSuffix} at ${time} ${dateLabel} (${scheduledDate}).`,
                  activityId: newRoutineId,
                  activityTitle: title,
                  locationContext,
                  proposalId: `${newRoutineId}:caregiver:${cg.caregiverId}`,
                  actionUrl: '/caregiver',
                  senderUid: authUid || effectivePatientId,
                  senderName: `${patientDisplayName} (via Asha)`,
                  senderRole: 'patient',
                });
              } catch {
                sharingFailed = true;
              }
            }
          }

          if (!sharingFailed && hasDoctor) {
            try {
              await NotificationService.createNotification({
                patientId: effectivePatientId,
                recipientRole: 'doctor',
                type: 'ROUTINE_ADDED',
                title: `Patient Activity Record via Asha: ${title}`,
                message: `New activity planned by ${patientDisplayName}: ${title}${contextSuffix} at ${time} ${dateLabel} (${scheduledDate}).`,
                activityId: newRoutineId,
                activityTitle: title,
                locationContext,
                proposalId: `${newRoutineId}:doctor`,
                actionUrl: '/doctor',
                senderUid: authUid || effectivePatientId,
                senderName: `${patientDisplayName} (via Asha)`,
                senderRole: 'patient',
              });
            } catch {
              sharingFailed = true;
            }
          }

          const shareSummaryEn = sharingFailed
            ? 'It is saved in your activities, though sharing notification delivery could not be confirmed.'
            : hasCaregiver && hasDoctor
            ? 'Your linked caregiver and doctor can see it in your activity record.'
            : hasCaregiver
            ? 'Your linked caregiver can see it in your activity record.'
            : hasDoctor
            ? 'Your linked doctor can see it in your activity record.'
            : 'It is saved in your personal activity record.';

          const speechEn = `Done! I've added '${title}' to your activities for ${dateLabel} at ${time}. ${shareSummaryEn}`;
          const speechHi = `हो गया! मैंने '${title}' को ${dateLabel === 'tomorrow' ? 'कल' : 'आज'} ${time} के लिए आपकी गतिविधियों में जोड़ दिया है।`;

          return {
            success: true,
            status: 'saved_locally',
            message: `Created activity '${title}' at ${time} (${scheduledDate})`,
            speechHi,
            speechEn,
            speechByLang: {
              en: speechEn,
              hi: speechHi,
              mr: `${time} साठी '${title}' तुमच्या उपक्रमांमध्ये जतन केले आहे.`,
              bn: `${time}-এর জন্য '${title}' আপনার কার্যক্রমে সংরক্ষণ করা হয়েছে।`,
              ta: `${time} மணிக்கு '${title}' உங்கள் செயல்பாடுகளில் சேர்க்கப்பட்டது.`,
              te: `${time} కు '${title}' మీ కార్యకలాపాలలో సేవ్ చేయబడింది.`,
              kn: `${time} ಕ್ಕೆ '${title}' ನಿಮ್ಮ ಚಟುವಟಿಕೆಗಳಲ್ಲಿ ಉಳಿಸಲಾಗಿದೆ.`,
            },
          };
        }

        case 'CREATE_NOTE': {
          const title = pending.title || 'Personal Reflection';
          const content = pending.details.content || pending.title;
          const category = pending.details.category || 'general';

          const note = await NotesService.createNote(patientId, {
            title,
            content,
            category,
            isPinned: pending.details.isPinned || false,
          });

          const isCloudSynced = note.syncStatus === 'synced';
          return {
            success: true,
            status: isCloudSynced ? 'synced_cloud' : 'saved_locally',
            message: `Created note: ${title}`,
            speechHi: isCloudSynced
              ? `आपका नया नोट '${title}' क्लाउड में सहेज लिया गया है!`
              : `आपका नया नोट '${title}' इस डिवाइस पर सुरक्षित रूप से सहेज लिया गया है।`,
            speechEn: isCloudSynced
              ? `Your new note '${title}' has been safely synced to the cloud.`
              : `Your note '${title}' has been safely preserved on this device and is waiting to sync.`,
            speechByLang: {
              en: isCloudSynced
                ? `Your new note '${title}' has been safely synced to the cloud.`
                : `Your note '${title}' has been safely preserved on this device and is waiting to sync.`,
              hi: isCloudSynced
                ? `आपका नया नोट '${title}' क्लाउड में सहेज लिया गया है!`
                : `आपका नया नोट '${title}' इस डिवाइस पर सुरक्षित रूप से सहेज लिया गया है।`,
              mr: `तुमची नवीन नोंद '${title}' सुरक्षितपणे जतन केली आहे.`,
              bn: `আপনার নতুন নোট '${title}' নিরাপদে সংরক্ষণ করা হয়েছে।`,
              ta: `உங்கள் புதிய குறிப்பு '${title}' பாதுகாப்பாகச் சேமிக்கப்பட்டது.`,
              te: `మీ కొత్త గమనిక '${title}' సురక్షితంగా సేవ్ చేయబడింది.`,
              kn: `ನಿಮ್ಮ ಹೊಸ ಟಿಪ್ಪಣಿ '${title}' ಸುರಕ್ಷಿತವಾಗಿ ಉಳಿಸಲಾಗಿದೆ.`,
            },
          };
        }

        case 'CREATE_CALENDAR_EVENT': {
          const title = pending.title || 'Family Moment';
          const date = pending.details.date || new Date().toISOString().split('T')[0];
          const startTime = pending.details.time || '10:00';
          const startAt = new Date(`${date}T${startTime.length === 5 ? startTime : '10:00'}:00`).toISOString();

          const event = await CalendarService.createEvent(patientId, {
            title,
            startAt,
            category: (pending.details.category as any) || 'personal',
            isAllDay: false,
            isPrivate: false,
          });

          const isCloudSynced = event.syncStatus === 'synced';
          return {
            success: true,
            status: isCloudSynced ? 'synced_cloud' : 'saved_locally',
            message: `Created event: ${title}`,
            speechHi: isCloudSynced
              ? `आपका कार्यक्रम '${title}' क्लाउड कैलेंडर में जोड़ दिया गया है!`
              : `आपका कार्यक्रम '${title}' इस डिवाइस पर कैलेंडर में जोड़ दिया गया है।`,
            speechEn: isCloudSynced
              ? `I have scheduled '${title}' in your cloud calendar for ${date} at ${startTime}.`
              : `I have scheduled '${title}' in your calendar for ${date} at ${startTime} on this device.`,
            speechByLang: {
              en: isCloudSynced
                ? `I have scheduled '${title}' in your cloud calendar for ${date} at ${startTime}.`
                : `I have scheduled '${title}' in your calendar for ${date} at ${startTime} on this device.`,
              hi: isCloudSynced
                ? `आपका कार्यक्रम '${title}' क्लाउड कैलेंडर में जोड़ दिया गया है!`
                : `आपका कार्यक्रम '${title}' इस डिवाइस पर कैलेंडर में जोड़ दिया गया है।`,
              mr: `'${title}' हा कार्यक्रम ${date} रोजी ${startTime} वाजता कॅलेंडरमध्ये जतन केला आहे.`,
              bn: `'${title}' অনুষ্ঠানটি ${date} তারিখে ${startTime}-এ ক্যালেন্ডারে যুক্ত করা হয়েছে।`,
              ta: `'${title}' நிகழ்வு ${date} அன்று ${startTime} மணிக்கு நாட்காட்டியில் சேமிக்கப்பட்டது.`,
              te: `'${title}' కార్యక్రమం ${date} నాడు ${startTime} కు క్యాలెండర్‌లో చేర్చబడింది.`,
              kn: `'${title}' ಕಾರ್ಯಕ್ರಮವನ್ನು ${date} ರಂದು ${startTime} ಕ್ಕೆ ಕ್ಯಾಲೆಂಡರ್‌ನಲ್ಲಿ ಉಳಿಸಲಾಗಿದೆ.`,
            },
          };
        }

        default:
          return {
            success: false,
            status: 'failed',
            message: 'Unsupported action type',
            speechHi: 'यह क्रिया अभी समर्थित नहीं है।',
            speechEn: 'This action is not currently supported.',
            speechByLang: {
              en: 'This action is not currently supported.',
              hi: 'यह क्रिया अभी समर्थित नहीं है।',
              mr: 'ही कृती सध्या उपलब्ध नाही.',
              bn: 'এই কাজটি বর্তমানে সমর্থিত নয়।',
              ta: 'இந்தச் செயல் தற்போது ஆதரிக்கப்படவில்லை.',
              te: 'ఈ చర్య ప్రస్తుతం అందుబాటులో లేదు.',
              kn: 'ಈ ಕ್ರಿಯೆಗೆ ಪ್ರಸ್ತುತ ಬೆಂಬಲವಿಲ್ಲ.',
            },
          };
      }
    } catch (err: any) {
      return {
        success: false,
        status: 'failed',
        message: err?.message || 'Error executing action',
        speechHi: 'सहेजते समय एक समस्या आई। आप दोबारा प्रयास कर सकते हैं।',
        speechEn: 'I encountered an issue while saving. You can safely try again.',
        speechByLang: {
          en: 'I encountered an issue while saving. You can safely try again.',
          hi: 'सहेजते समय एक समस्या आई। आप दोबारा प्रयास कर सकते हैं।',
          mr: 'जतन करताना एक अडचण आली. तुम्ही पुन्हा प्रयत्न करू शकता.',
          bn: 'সংরক্ষণ করার সময় একটি সমস্যা হয়েছে। আপনি আবার চেষ্টা করতে পারেন।',
          ta: 'சேமிக்கும்போது சிக்கல் ஏற்பட்டது. நீங்கள் மீண்டும் முயற்சிக்கலாம்.',
          te: 'సేవ్ చేయడంలో సమస్య ఎదురైంది. మీరు మళ్లీ ప్రయత్నించవచ్చు.',
          kn: 'ಉಳಿಸುವಾಗ ಸಮಸ್ಯೆ ಎದುರಾಯಿತು. ನೀವು ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಬಹುದು.',
        },
        retryAvailable: true,
        pendingAction: pending,
      };
    } finally {
      this.executingSet.delete(pending.id);
    }
  }
}

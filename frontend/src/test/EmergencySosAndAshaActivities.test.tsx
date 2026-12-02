import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import {
  classifyEmergencyScenario,
  dispatchEmergencyPlan,
  clearEmergencyCooldownForTests,
} from '../features/safety/services/emergencyRoutingService.js';
import { EmergencyResponseModal } from '../features/safety/components/EmergencyResponseModal.js';
import { TopBar } from '../components/layout/TopBar.js';
import { NotificationService } from '../features/notifications/services/notificationService.js';
import { RelationshipManagementService } from '../features/relationships/services/relationshipService.js';
import { RoutineService } from '../features/routines/services/routineService.js';
import { ConversationEngine } from '../features/ai-companion/services/conversationEngine.js';
import { ConversationActionRegistry } from '../features/ai-companion/services/conversationActionRegistry.js';
import { AuthProvider } from '../context/AuthContext.js';
import { LanguageProvider } from '../context/LanguageContext.js';
import { AccessibilityProvider } from '../context/AccessibilityContext.js';

describe('SOS Emergency Restoration, Scenario Routing & Asha Real Activity Creation', () => {
  beforeEach(() => {
    localStorage.clear();
    clearEmergencyCooldownForTests();
    NotificationService.clearCache();
    ConversationActionRegistry.clearAll();
    vi.restoreAllMocks();
  });

  describe('1. Scenario-Based Emergency Classification & Routing', () => {
    it('classifies Fire, Serious Medical, Minor Injury, Crime/Threat, and Caregiver-Only accurately while ignoring negated/past text', () => {
      expect(classifyEmergencyScenario('There is a fire in the kitchen')?.scenario).toBe('fire');
      expect(classifyEmergencyScenario('I have severe chest pain and difficulty breathing')?.scenario).toBe(
        'serious_medical'
      );
      expect(classifyEmergencyScenario('I have a small cut on my finger')?.scenario).toBe('minor_injury');
      expect(classifyEmergencyScenario('Someone is breaking into my house')?.scenario).toBe('crime_threat');
      expect(classifyEmergencyScenario('Call my caregiver please')?.scenario).toBe('caregiver_assistance');
      expect(classifyEmergencyScenario('I have no chest pain today')).toBeNull();
      expect(classifyEmergencyScenario('Twenty years ago I had a fire drill')).toBeNull();
    });

    it('Scenario A (Fire): routes to emergency 112, ambulance 108, caregiver alert, and shares permitted location', async () => {
      localStorage.setItem('saksham_location_consent_demo-patient-001', 'granted');
      localStorage.setItem(
        'saksham_patient_last_gps_demo-patient-001',
        JSON.stringify({ lat: 28.6139, lng: 77.209, label: 'Home' })
      );

      const plan = await dispatchEmergencyPlan({
        patientId: 'demo-patient-001',
        patientName: 'Sunita Sharma',
        scenario: 'fire',
        reportedDetails: 'Smoke and fire in the kitchen',
      });

      expect(plan.rule.callEmergencyService).toBe(true);
      expect(plan.rule.callAmbulance).toBe(true);
      expect(plan.rule.alertCaregiver).toBe(true);
      expect(plan.steps.some((s) => s.telHref === 'tel:112' && s.status === 'Call ready')).toBe(true);
      expect(plan.steps.some((s) => s.telHref === 'tel:108' && s.status === 'Call ready')).toBe(true);
      expect(plan.steps.some((s) => s.status === 'Message queued in Saksham')).toBe(true);
      expect(plan.location.available).toBe(true);
      expect(plan.structuredMessage).toContain('EMERGENCY ALERT');
      expect(plan.structuredMessage).toContain('fire');
      expect(plan.structuredMessage).toContain('28.6139');
    });

    it('Scenario C (Minor Injury) & E (Caregiver): alerts caregiver only without auto-dispatching 112/108, and allows manual escalation', async () => {
      const minorPlan = await dispatchEmergencyPlan({
        patientId: 'demo-patient-001',
        patientName: 'Sunita Sharma',
        scenario: 'minor_injury',
        reportedDetails: 'Small cut while peeling fruit',
      });
      expect(minorPlan.rule.callEmergencyService).toBe(false);
      expect(minorPlan.rule.callAmbulance).toBe(false);
      expect(minorPlan.rule.allowManualAmbulanceEscalation).toBe(true);
      expect(minorPlan.structuredMessage).toContain('CARE ALERT');

      const cgPlan = await dispatchEmergencyPlan({
        patientId: 'demo-patient-001',
        patientName: 'Sunita Sharma',
        scenario: 'caregiver_assistance',
        reportedDetails: 'I feel confused and want my daughter',
      });
      expect(cgPlan.rule.callEmergencyService).toBe(false);
      expect(cgPlan.rule.callAmbulance).toBe(false);
      expect(cgPlan.rule.alertCaregiver).toBe(true);
    });

    it('Scenario D (Crime/Threat): routes to police 112 and caregiver, and enables ambulance only if injured', async () => {
      const crimeNoInjury = await dispatchEmergencyPlan({
        patientId: 'demo-patient-001',
        scenario: 'crime_threat',
        reportedDetails: 'Someone is outside trying the door',
        hasInjurySignal: false,
      });
      expect(crimeNoInjury.rule.callEmergencyService).toBe(true);
      expect(crimeNoInjury.rule.callAmbulance).toBe(false);

      clearEmergencyCooldownForTests();
      const crimeInjured = await dispatchEmergencyPlan({
        patientId: 'demo-patient-001',
        scenario: 'crime_threat',
        reportedDetails: 'Intruder pushed me and I am bleeding',
        hasInjurySignal: true,
      });
      expect(crimeInjured.rule.callEmergencyService).toBe(true);
      expect(crimeInjured.rule.callAmbulance).toBe(true);
    });

    it('prevents duplicate dispatches within cooldown and reports Action failed honestly if notification throws', async () => {
      const first = await dispatchEmergencyPlan({
        patientId: 'demo-patient-001',
        scenario: 'serious_medical',
        reportedDetails: 'Chest pain',
      });
      const second = await dispatchEmergencyPlan({
        patientId: 'demo-patient-001',
        scenario: 'serious_medical',
        reportedDetails: 'Chest pain',
      });
      expect(first.deduplicated).toBe(false);
      expect(second.deduplicated).toBe(true);

      clearEmergencyCooldownForTests();
      vi.spyOn(NotificationService, 'createNotification').mockRejectedValueOnce(new Error('Storage error'));
      const failedPlan = await dispatchEmergencyPlan({
        patientId: 'demo-patient-001',
        scenario: 'serious_medical',
        reportedDetails: 'Severe chest pain',
      });
      expect(failedPlan.steps.some((s) => s.status === 'Action failed')).toBe(true);
    });
  });

  describe('2. Restored TopBar SOS Button & Emergency Modal Flow', () => {
    it('renders SOS button for patient in TopBar and opens EmergencyResponseModal with interactive dialer status update', async () => {
      render(
        <MemoryRouter>
          <AuthProvider>
            <LanguageProvider>
              <AccessibilityProvider>
                <TopBar />
              </AccessibilityProvider>
            </LanguageProvider>
          </AuthProvider>
        </MemoryRouter>
      );

      const sosBtn = screen.getByTestId('topbar-sos-button');
      expect(sosBtn).toBeInTheDocument();
      fireEvent.click(sosBtn);

      expect(screen.getByTestId('emergency-sos-modal')).toBeInTheDocument();
      fireEvent.click(screen.getByTestId('sos-scenario-fire'));

      await waitFor(() => {
        expect(screen.getByTestId('sos-action-steps')).toBeInTheDocument();
      });

      const call112Link = screen.getByTestId('sos-call-link-emergency-service');
      expect(call112Link).toHaveAttribute('href', 'tel:112');
      fireEvent.click(call112Link);
      expect(screen.getByText('Call initiated through phone dialer')).toBeInTheDocument();
    });

    it('supports manual ambulance escalation from Minor Injury modal view', async () => {
      render(
        <EmergencyResponseModal
          isOpen={true}
          onClose={() => {}}
          patientId="demo-patient-001"
          patientName="Sunita Sharma"
          initialScenario="minor_injury"
          initialDetails="Small cut"
        />
      );

      await waitFor(() => {
        expect(screen.getByTestId('sos-escalate-ambulance-btn')).toBeInTheDocument();
      });
    });
  });

  describe('3. Asha Real Activity Creation & Authorized Caregiver/Doctor Sharing', () => {
    it('asks for missing time without fabricating when patient says "Add a walk to my activities today"', () => {
      const res = ConversationEngine.process(
        'Add a walk to my activities today.',
        undefined,
        'en',
        'demo-patient-001'
      );
      expect(res.intent).toBe('REMINDER_ADD');
      expect(res.missingInfoPrompt).toBe('time');
      expect(res.pendingConfirmation).toBeUndefined();
    });

    it('creates persisted activity with attribution and shares with linked caregiver and doctor after confirmation', async () => {
      const proposal = ConversationEngine.process(
        'I want to paint at 4 PM.',
        undefined,
        'en',
        'demo-patient-001'
      );
      expect(proposal.intent).toBe('REMINDER_ADD');
      expect(proposal.pendingConfirmation).toBeDefined();

      const execRes = await ConversationActionRegistry.executePendingConfirmation(
        'demo-patient-001',
        proposal.pendingConfirmation!.id,
        'demo-patient-001'
      );
      expect(execRes.success).toBe(true);
      expect(execRes.speechEn).toContain('caregiver and doctor');

      const routines = RoutineService.getRoutines('demo-patient-001');
      const created = routines.find((r) => r.title.toLowerCase().includes('paint'));
      expect(created).toBeDefined();
      expect(created?.scheduledTime).toBe('04:00 PM');
      expect(created?.createdByRole).toBe('patient');
      expect(created?.creationMethod).toBe('asha');
      expect(created?.sharedWithCaregiver).toBe(true);
      expect(created?.sharedWithDoctor).toBe(true);

      const cgNotifs = NotificationService.getNotifications('demo-patient-001', 'caregiver');
      const drNotifs = NotificationService.getNotifications('demo-patient-001', 'doctor');
      expect(cgNotifs.some((n) => n.activityId === created?.id)).toBe(true);
      expect(drNotifs.some((n) => n.activityId === created?.id)).toBe(true);
    });

    it('interprets "after lunch" and "tomorrow" and blocks cross-patient unauthorized creation', async () => {
      const proposal = ConversationEngine.process(
        'Schedule a music activity after lunch tomorrow.',
        undefined,
        'en',
        'demo-patient-001'
      );
      expect(proposal.pendingConfirmation?.details.time).toBe('01:30 PM');
      expect(proposal.pendingConfirmation?.details.dateLabel).toBe('tomorrow');

      // Unauthorized cross-patient attempt blocked
      const unauth = await ConversationActionRegistry.executePendingConfirmation(
        'demo-patient-001',
        proposal.pendingConfirmation!.id,
        'other-patient-999'
      );
      expect(unauth.success).toBe(false);
      expect(unauth.status).toBe('permission_denied');
    });

    it('detects realistic smoke/fire phrases while preserving negation and historical guards', () => {
      expect(classifyEmergencyScenario('I smell smoke.')?.scenario).toBe('fire');
      expect(classifyEmergencyScenario('There is smoke.')?.scenario).toBe('fire');
      expect(classifyEmergencyScenario('Smoke is coming into my room.')?.scenario).toBe('fire');
      expect(classifyEmergencyScenario('The room is filling with smoke.')?.scenario).toBe('fire');

      expect(classifyEmergencyScenario("I don't smell smoke")).toBeNull();
      expect(classifyEmergencyScenario('I remember the smoke from last year')).toBeNull();
    });

    it('routes ambiguous urgent help phrases to ambiguous_emergency triage with 112 and caregiver alert', async () => {
      for (const phrase of [
        'Help, something is wrong.',
        'I need help urgently.',
        'Something bad is happening.',
      ]) {
        expect(classifyEmergencyScenario(phrase)?.scenario).toBe('ambiguous_emergency');
      }

      const plan = await dispatchEmergencyPlan({
        patientId: 'demo-patient-001',
        scenario: 'ambiguous_emergency',
        reportedDetails: 'Help, something is wrong.',
      });

      expect(plan.scenario).toBe('ambiguous_emergency');
      expect(plan.rule.emergencyNumber).toBe('112');
      expect(plan.rule.callEmergencyService).toBe(true);
      expect(plan.rule.alertCaregiver).toBe(true);
      expect(plan.structuredMessage).toContain('URGENT');
      expect(plan.rule.safetyInstructions.join(' ').toLowerCase()).toContain('what happened');
      const cgNotifs = NotificationService.getNotifications('demo-patient-001', 'caregiver');
      expect(cgNotifs.length).toBeGreaterThan(0);
    });

    it('recognizes natural activity phrasing without inventing missing times', () => {
      const walkMissingTime = ConversationEngine.process(
        'Add a walk for today.',
        undefined,
        'en',
        'demo-patient-001'
      );
      expect(walkMissingTime.pendingConfirmation).toBeUndefined();
      expect(walkMissingTime.missingInfoPrompt).toBe('time');

      const paintingComplete = ConversationEngine.process(
        'Schedule painting at 4 PM.',
        undefined,
        'en',
        'demo-patient-001'
      );
      expect(paintingComplete.pendingConfirmation?.actionType).toBe('CREATE_REMINDER');
      expect(paintingComplete.pendingConfirmation?.details.time).toBe('04:00 PM');

      const addActivityMissingTime = ConversationEngine.process(
        'Add painting to my activities.',
        undefined,
        'en',
        'demo-patient-001'
      );
      expect(addActivityMissingTime.pendingConfirmation).toBeUndefined();
      expect(addActivityMissingTime.missingInfoPrompt).toBe('time');

      const remindMissingTime = ConversationEngine.process(
        'Remind me to water plants.',
        undefined,
        'en',
        'demo-patient-001'
      );
      expect(remindMissingTime.pendingConfirmation).toBeUndefined();
      expect(remindMissingTime.missingInfoPrompt).toBe('time');
    });

    it('accepts valid times and rejects invalid times with a clear clarification prompt', () => {
      for (const validTime of ['4 PM', '04:30 PM', '12 AM', '12 PM', '9:15 AM']) {
        const res = ConversationEngine.process(
          `Schedule walk at ${validTime}`,
          undefined,
          'en',
          'demo-patient-001'
        );
        expect(res.pendingConfirmation?.actionType).toBe('CREATE_REMINDER');
      }

      for (const invalidTime of ['25:99 PM', '13 PM', '12:75 AM', '0 PM']) {
        const res = ConversationEngine.process(
          `Schedule walk at ${invalidTime}`,
          undefined,
          'en',
          'demo-patient-001'
        );
        expect(res.pendingConfirmation).toBeUndefined();
        expect(res.missingInfoPrompt).toBe('time');
      }
    });

    it('fails cleanly and skips notifications when RoutineService storage fails', async () => {
      const proposal = ConversationEngine.process(
        'Schedule painting at 4 PM.',
        undefined,
        'en',
        'demo-patient-001'
      );
      expect(proposal.pendingConfirmation).toBeDefined();

      const setItemSpy = vi
        .spyOn(window.localStorage, 'setItem')
        .mockImplementation(() => {
          throw new Error('QuotaExceeded');
        });

      try {
        const result = await ConversationActionRegistry.executePendingConfirmation(
          'demo-patient-001',
          proposal.pendingConfirmation!.id,
          'demo-patient-001'
        );

        expect(result.success).toBe(false);
        expect(result.status).toBe('failed');
        expect(result.speechEn.toLowerCase()).not.toContain('saved');
        expect(NotificationService.getNotifications('demo-patient-001', 'caregiver')).toHaveLength(0);
        expect(NotificationService.getNotifications('demo-patient-001', 'doctor')).toHaveLength(0);
      } finally {
        setItemSpy.mockRestore();
      }
    });

    it('tags indoor/outdoor context and sends deduplicated awareness notifications to authorized caregivers and connected family only', async () => {
      const teamSpy = vi.spyOn(RelationshipManagementService, 'fetchPatientCareTeam').mockResolvedValue({
        assignedDoctors: [],
        pendingReports: [],
        connectedCaregivers: [
          {
            id: 'cg-family-1_demo-patient-001',
            caregiverId: 'cg-family-1',
            patientId: 'demo-patient-001',
            patientName: 'Sunita Sharma',
            caregiverName: 'Ananya (Daughter)',
            relationshipType: 'daughter',
            status: 'active',
            consentBasis: 'patient_informed_consent',
            permissions: {
              canViewDashboard: true,
              canManageRoutines: true,
              canMonitorActivities: true,
              canReceiveAlerts: true,
              canAssistMemoryCues: true,
              canCommunicateWithDoctor: true,
              canViewRestrictedClinical: false,
              canReadCalendar: true,
              canCreateCalendarEvents: true,
              canEditCalendarEvents: true,
              canDeleteCalendarEvents: false,
            },
            createdAt: '2026-01-01T00:00:00Z',
            updatedAt: '2026-01-01T00:00:00Z',
          },
          {
            id: 'cg-revoked-2_demo-patient-001',
            caregiverId: 'cg-revoked-2',
            patientId: 'demo-patient-001',
            patientName: 'Sunita Sharma',
            caregiverName: 'Revoked User',
            relationshipType: 'relative',
            status: 'revoked',
            consentBasis: 'patient_informed_consent',
            permissions: {
              canViewDashboard: false,
              canManageRoutines: false,
              canMonitorActivities: false,
              canReceiveAlerts: false,
              canAssistMemoryCues: false,
              canCommunicateWithDoctor: false,
              canViewRestrictedClinical: false,
              canReadCalendar: false,
              canCreateCalendarEvents: false,
              canEditCalendarEvents: false,
              canDeleteCalendarEvents: false,
            },
            createdAt: '2026-01-01T00:00:00Z',
            updatedAt: '2026-01-01T00:00:00Z',
          },
        ],
      });

      try {
        // 1. Indoor activity
        const indoorProp = ConversationEngine.process(
          'Schedule painting at home at 4 PM.',
          undefined,
          'en',
          'demo-patient-001'
        );
        const indoorExec = await ConversationActionRegistry.executePendingConfirmation(
          'demo-patient-001',
          indoorProp.pendingConfirmation!.id,
          'demo-patient-001'
        );
        expect(indoorExec.success).toBe(true);

        // 2. Outdoor activity with date and time
        const outdoorProp = ConversationEngine.process(
          'Schedule walk outside at 5 PM tomorrow.',
          undefined,
          'en',
          'demo-patient-001'
        );
        const outdoorExec = await ConversationActionRegistry.executePendingConfirmation(
          'demo-patient-001',
          outdoorProp.pendingConfirmation!.id,
          'demo-patient-001'
        );
        expect(outdoorExec.success).toBe(true);

        const routines = RoutineService.getRoutines('demo-patient-001');
        const indoorRoutine = routines.find((r) => r.title.toLowerCase().includes('paint'));
        const outdoorRoutine = routines.find((r) => r.title.toLowerCase().includes('walk'));
        expect(indoorRoutine?.locationContext).toBe('indoor');
        expect(outdoorRoutine?.locationContext).toBe('outdoor');
        expect(outdoorRoutine?.scheduledTime).toBe('05:00 PM');

        // Authorized family member receives both; revoked/unauthorized user receives neither
        const familyNotifs = NotificationService.getNotifications('demo-patient-001', 'caregiver', 'cg-family-1');
        const revokedNotifs = NotificationService.getNotifications('demo-patient-001', 'caregiver', 'cg-revoked-2');
        const unrelatedPatientNotifs = NotificationService.getNotifications('other-patient-999', 'caregiver');

        expect(familyNotifs.some((n) => n.message.includes('(at home)') && n.message.includes('04:00 PM'))).toBe(true);
        expect(familyNotifs.some((n) => n.message.includes('(outside)') && n.message.includes('05:00 PM tomorrow'))).toBe(true);
        expect(revokedNotifs).toHaveLength(0);
        expect(unrelatedPatientNotifs).toHaveLength(0);

        // Duplicate notification prevention for the same activity + recipient
        const beforeCount = familyNotifs.length;
        await NotificationService.createNotification({
          patientId: 'demo-patient-001',
          recipientRole: 'caregiver',
          recipientUid: 'cg-family-1',
          type: 'ROUTINE_ADDED',
          title: familyNotifs[0].title,
          message: familyNotifs[0].message,
          activityId: familyNotifs[0].activityId,
          activityTitle: familyNotifs[0].activityTitle,
          proposalId: familyNotifs[0].proposalId,
        });
        const afterCount = NotificationService.getNotifications('demo-patient-001', 'caregiver', 'cg-family-1').length;
        expect(afterCount).toBe(beforeCount);
      } finally {
        teamSpy.mockRestore();
      }
    });
  });
});

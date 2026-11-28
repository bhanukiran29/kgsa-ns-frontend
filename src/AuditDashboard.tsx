/// <reference types="vite/client" />
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Card, Button, Form, Alert, ProgressBar } from 'react-bootstrap';
import './App.css';

// ============================================================
// KGSA-NS Phase 8 — Frontend Backend Integration (Milestone 2.4)
// ============================================================
//
// Connects to the FastAPI backend (POST /api/audit) in Real Backend mode
// and displays the canonical ReasoningTrace.to_dict() structure.
// Demo mode operates independently with explicit DEMO labeling;
// real and demo results are never mixed or confused.
// ============================================================

// --- Types ---

type AuditStatus = 'pass' | 'review' | 'reject' | 'insufficient';

type RuleId = 'NS1' | 'NS2' | 'NS3';

interface PatientFeatures {
  id?: string;
  subjectId?: string;
  age: number;
  enhancingFraction: number;
  neuralPred: 'IDH_mutant' | 'IDH_wildtype';
  pMutant: number;
  pWildtype: number;
}

interface RuleEvaluation {
  ruleId: RuleId | string;
  active: boolean;
  young?: number;
  old?: number;
  lowEnh?: number;
  highEnh?: number;
  antecedents?: Record<string, number>;
  product: number;
  hypothesis: string;
}

interface ReasoningTrace {
  patient_id: string;
  neural_prediction: string;
  neural_confidence: number;
  neural_prob_mutant: number;
  neural_prob_wildtype: number;
  fold: number | null;
  patient_facts: any[];
  predicate_activations: Record<string, number>;
  rule_evaluations: Array<{
    rule_id: string;
    fired?: boolean;
    active?: boolean;
    weighted_activation?: number;
    conjunction_value?: number;
    product?: number;
    hypothesis?: string;
    conclusion?: {
      hypothesis?: string;
      strength?: number;
      description?: string;
    };
    antecedent_activations?: Record<string, number>;
    young?: number;
    old?: number;
    lowEnhancement?: number;
    highEnhancement?: number;
  }>;
  derived_facts: any[];
  evidence_for_mutant: number;
  evidence_for_wildtype: number;
  ambiguity_signal: number;
  raw_conflict_score: number;
  conflict_score: number;
  audit_status: string;
  knowledge_coverage: number;
  has_missing_evidence?: boolean;
  missing_predicates?: string[];
  ns4_activation?: number;
  ns4_reduction_applied?: boolean;
  evidence_for_neural_pred?: number;
  evidence_against_neural_pred?: number;
  support_rule_ids?: string[];
  opposition_rule_ids?: string[];
  n_rules_evaluated: number;
  n_rules_fired: number;
  fired_rule_ids: string[];
  operator_config?: {
    t_norm: string;
    t_conorm: string;
    enable_ns4: boolean;
    [key: string]: any;
  };
  [key: string]: any;
}

interface AuditResult {
  patientId: string;
  conflictScore: number;
  auditStatus: AuditStatus;
  rawAuditStatus?: string;
  neuralPrediction?: string;
  neuralConfidence?: number;
  rules: RuleEvaluation[];
  knowledgeCoverage?: number;
  evidenceForMutant?: number;
  evidenceForWildtype?: number;
  ambiguitySignal?: number;
  rawConflictScore?: number;
  evidenceForNeuralPred?: number;
  evidenceAgainstNeuralPred?: number;
  supportRuleIds?: string[];
  oppositionRuleIds?: string[];
  firedRuleIds?: string[];
  predicateActivations?: Record<string, number>;
  derivedFacts?: Array<{
    predicate?: string;
    value?: number;
    confidence?: number;
    source?: string;
  }>;
  hasMissingEvidence?: boolean;
  missingPredicates?: string[];
  ns4Activation?: number;
  ns4ReductionApplied?: boolean;
  operatorConfig?: {
    t_norm: string;
    t_conorm: string;
    enable_ns4: boolean;
  };
  demoDataFlag: boolean;
}

// --- Color mappings per the UI Handoff Spec ---
const STATUS_COLORS: Record<AuditStatus, { label: string; bg: string }> = {
  pass: { label: 'AUDIT: PASSED', bg: '#10b981' },
  review: { label: 'AUDIT: REVIEW', bg: '#f59e0b' },
  reject: { label: 'AUDIT: FLAGGED', bg: '#ef4444' },
  insufficient: { label: 'NO EVIDENCE', bg: '#64748b' },
};

// Rule hypothesis display labels
const HYPOTHESIS_LABELS: Record<string, string> = {
  SUPPORTS_IDH_MUTANT: 'Supports IDH Mutant',
  SUPPORTS_IDH_WILDTYPE: 'Supports IDH Wildtype',
  AMBIGUOUS_MIXED_EVIDENCE: 'Ambiguous Mixed Evidence',
};

// --- API Configuration ---
const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000';

// --- Sample data for demo (labeled DEMO) ---
const demoCases: PatientFeatures[] = [
  {
    id: 'DEMO-UCSF-PDGM-0001',
    subjectId: 'DEMO-UCSF-PDGM-0001',
    age: 62,
    enhancingFraction: 0.48,
    neuralPred: 'IDH_wildtype',
    pMutant: 0.0821,
    pWildtype: 0.9179,
  },
  {
    id: 'DEMO-UCSF-PDGM-0002',
    subjectId: 'DEMO-UCSF-PDGM-0002',
    age: 35,
    enhancingFraction: 0.12,
    neuralPred: 'IDH_mutant',
    pMutant: 0.9179,
    pWildtype: 0.0821,
  },
];

// Independent local DEMO evaluation (never calls real backend, always labeled DEMO)
function buildDemoAuditResult(features: PatientFeatures): AuditResult {
  const young = features.age <= 45 ? Math.max(0, Math.min(1, (50 - features.age) / 15)) : 0;
  const old = features.age >= 55 ? Math.max(0, Math.min(1, (features.age - 50) / 15)) : 0;
  const lowEnh =
    features.enhancingFraction <= 0.25
      ? Math.max(0, Math.min(1, (0.35 - features.enhancingFraction) / 0.25))
      : 0;
  const highEnh =
    features.enhancingFraction >= 0.35
      ? Math.max(0, Math.min(1, (features.enhancingFraction - 0.25) / 0.25))
      : 0;

  const ns1 = Math.max(0, young + lowEnh - 1);
  const ns2 = Math.max(0, old + highEnh - 1);
  const ns3 = Math.max(0, young + highEnh - 1);

  const evidenceForMutant = ns1;
  const evidenceForWildtype = ns2;
  const isMutantPred = features.neuralPred === 'IDH_mutant';
  const support = isMutantPred ? evidenceForMutant : evidenceForWildtype;
  const opposition = isMutantPred ? evidenceForWildtype : evidenceForMutant;
  const coverage = Math.min(1, Math.max(evidenceForMutant, evidenceForWildtype, ns3));

  let conflictScore = 0;
  let auditStatus: AuditStatus = 'insufficient';
  if (coverage < 0.05) {
    auditStatus = 'insufficient';
    conflictScore = 0;
  } else {
    conflictScore = Number(
      Math.min(1, Math.max(0, opposition * (1 - support * 0.5) + ns3 * 0.35)).toFixed(3)
    );
    if (conflictScore >= 0.5) {
      auditStatus = 'reject';
    } else if (conflictScore >= 0.25 || ns3 > support) {
      auditStatus = 'review';
    } else {
      auditStatus = 'pass';
    }
  }

  return {
    patientId: features.subjectId || features.id || 'DEMO-CASE-001',
    conflictScore,
    auditStatus,
    neuralPrediction: features.neuralPred,
    neuralConfidence: Math.max(features.pMutant, features.pWildtype),
    rules: [
      {
        ruleId: 'NS1',
        active: ns1 > 0,
        young,
        lowEnh,
        antecedents: { YoungAge: young, LowEnhancement: lowEnh },
        product: ns1,
        hypothesis: 'SUPPORTS_IDH_MUTANT',
      },
      {
        ruleId: 'NS2',
        active: ns2 > 0,
        old,
        highEnh,
        antecedents: { OldAge: old, HighEnhancement: highEnh },
        product: ns2,
        hypothesis: 'SUPPORTS_IDH_WILDTYPE',
      },
      {
        ruleId: 'NS3',
        active: ns3 > 0,
        young,
        highEnh,
        antecedents: { YoungAge: young, HighEnhancement: highEnh },
        product: ns3,
        hypothesis: 'AMBIGUOUS_MIXED_EVIDENCE',
      },
    ],
    knowledgeCoverage: Number(coverage.toFixed(3)),
    evidenceForMutant: Number(evidenceForMutant.toFixed(3)),
    evidenceForWildtype: Number(evidenceForWildtype.toFixed(3)),
    ambiguitySignal: Number(ns3.toFixed(3)),
    rawConflictScore: conflictScore,
    evidenceForNeuralPred: Number(support.toFixed(3)),
    evidenceAgainstNeuralPred: Number(opposition.toFixed(3)),
    supportRuleIds: isMutantPred ? (ns1 > 0 ? ['NS1'] : []) : ns2 > 0 ? ['NS2'] : [],
    oppositionRuleIds: isMutantPred ? (ns2 > 0 ? ['NS2'] : []) : ns1 > 0 ? ['NS1'] : [],
    demoDataFlag: true,
  };
}

// --- Main Component ---
interface Props {
  initialCase?: PatientFeatures;
  demo?: boolean;
  onToggleMode?: () => void;
}

function AuditDashboard({ initialCase, demo = true, onToggleMode }: Props) {
  const [mode, setMode] = useState<'real' | 'demo'>(demo ? 'demo' : 'real');
  const [demoDataFlag, setDemoDataFlag] = useState<boolean>(demo);
  const [caseData, setCaseData] = useState<PatientFeatures | null>(
    initialCase || (demo ? demoCases[0] ?? null : null)
  );
  const [result, setResult] = useState<AuditResult | null>(
    demo ? buildDemoAuditResult(initialCase || demoCases[0]!) : null
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [budgetPercent, setBudgetPercent] = useState(20);
  const [lastSubmittedFeatures, setLastSubmittedFeatures] = useState<PatientFeatures | null>(null);
  const [backendHealth, setBackendHealth] = useState<'unknown' | 'ok' | 'unreachable'>('unknown');
  const [fieldErrors, setFieldErrors] = useState<{
    age?: string;
    enhancingFraction?: string;
    pMutant?: string;
    pWildtype?: string;
  }>({});
  const abortControllerRef = useRef<AbortController | null>(null);
  const requestSeqRef = useRef<number>(0);

  // Controlled form state for Patient Ingestion
  const [formAge, setFormAge] = useState<string>('62');
  const [formEnhFrac, setFormEnhFrac] = useState<string>('0.48');
  const [formNeuralPred, setFormNeuralPred] = useState<'IDH_mutant' | 'IDH_wildtype'>('IDH_wildtype');
  const [formPMutant, setFormPMutant] = useState<string>('0.0821');
  const [formPWildtype, setFormPWildtype] = useState<string>('0.9179');
  const [formSubjectId, setFormSubjectId] = useState<string>('DEMO-UCSF-PDGM-0001');

  // Abort any active backend request on component unmount
  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort('unmount');
      abortControllerRef.current = null;
      requestSeqRef.current += 1;
    };
  }, []);

  // Sync with parent `demo` prop
  useEffect(() => {
    abortControllerRef.current?.abort('mode-switch');
    abortControllerRef.current = null;
    requestSeqRef.current += 1;

    const nextMode = demo ? 'demo' : 'real';
    setMode(nextMode);
    setDemoDataFlag(demo);
    setLoading(false);
    setError(null);
    setFieldErrors({});

    if (demo) {
      const sample = demoCases[0]!;
      setCaseData(sample);
      setResult(buildDemoAuditResult(sample));
      setLastSubmittedFeatures(null);
      setFormSubjectId(sample.subjectId || sample.id || 'DEMO-UCSF-PDGM-0001');
      setFormAge(String(sample.age));
      setFormEnhFrac(String(sample.enhancingFraction));
      setFormNeuralPred(sample.neuralPred);
      setFormPMutant(String(sample.pMutant));
      setFormPWildtype(String(sample.pWildtype));
    } else {
      setCaseData(null);
      setLastSubmittedFeatures(null);
      setResult((prev) => (prev?.demoDataFlag ? null : prev));
      setFormSubjectId((prev) => (prev.startsWith('DEMO-') ? 'CASE_001' : prev));
    }
  }, [demo]);

  // Check backend health when in real mode
  const checkBackendHealth = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/health`);
      setBackendHealth(res.ok ? 'ok' : 'unreachable');
    } catch {
      setBackendHealth('unreachable');
    }
  }, []);

  useEffect(() => {
    if (mode === 'real') {
      checkBackendHealth();
    }
  }, [mode, checkBackendHealth]);

  // Map RuleEvaluation dicts from the backend to the UI RuleEvaluation format
  function mapRuleEvaluations(
    backendRules: ReasoningTrace['rule_evaluations']
  ): RuleEvaluation[] {
    return backendRules.map((r) => ({
      ruleId: r.rule_id,
      active: Boolean(r.fired ?? r.active),
      young: r.antecedent_activations?.YoungAge ?? r.young,
      old: r.antecedent_activations?.OldAge ?? r.old,
      lowEnh: r.antecedent_activations?.LowEnhancement ?? r.lowEnhancement,
      highEnh: r.antecedent_activations?.HighEnhancement ?? r.highEnhancement,
      antecedents: r.antecedent_activations,
      product: Number(r.weighted_activation ?? r.conjunction_value ?? r.product ?? 0),
      hypothesis: r.conclusion?.hypothesis ?? r.hypothesis ?? 'UNKNOWN',
    }));
  }

  // Pipeline computation: Demo mode runs locally; Real mode calls FastAPI POST /api/audit
  const computeAudit = useCallback(
    async (features: PatientFeatures): Promise<void> => {
      setError(null);
      setLastSubmittedFeatures(features);

      if (mode === 'demo') {
        setResult(buildDemoAuditResult(features));
        return;
      }

      // Abort any previous in-flight request and clear stale results
      abortControllerRef.current?.abort('superseded');
      const controller = new AbortController();
      abortControllerRef.current = controller;
      const reqId = ++requestSeqRef.current;
      let timedOut = false;
      const timeoutId = window.setTimeout(() => {
        timedOut = true;
        controller.abort('timeout');
      }, 15000);

      setResult(null);
      setLoading(true);

      try {
        const payload = {
          age: features.age,
          enhancingFraction: features.enhancingFraction,
          predIdh: features.neuralPred,
          pMutant: features.pMutant,
          pWildtype: features.pWildtype,
          subjectId: features.subjectId || features.id || 'CASE_001',
        };

        const response = await fetch(`${API_BASE_URL}/api/audit`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(payload),
          signal: controller.signal,
        });

        if (!response.ok) {
          const errorData = await response.json().catch(() => null);
          const detail = errorData?.detail
            ? typeof errorData.detail === 'string'
              ? errorData.detail
              : JSON.stringify(errorData.detail)
            : `API error ${response.status}: ${response.statusText}`;
          const extra = errorData?.errors ? ` (${errorData.errors})` : '';
          throw new Error(`${detail}${extra}`);
        }

        const trace: ReasoningTrace = await response.json().catch(() => {
          throw new Error('Invalid JSON response received from backend.');
        });

        if (
          !trace ||
          typeof trace !== 'object' ||
          typeof trace.conflict_score !== 'number' ||
          typeof trace.audit_status !== 'string'
        ) {
          throw new Error('Unexpected response format returned by backend.');
        }

        if (reqId !== requestSeqRef.current) return;
        setBackendHealth('ok');

        const auditStatusMap: Record<string, AuditStatus> = {
          EVIDENCE_SUPPORT: 'pass',
          CONFLICT_DETECTED: 'reject',
          AMBIGUOUS: 'review',
          INSUFFICIENT_EVIDENCE: 'insufficient',
          NS4_CONFLICT_REDUCED: 'reject',
        };

        const mappedStatus = auditStatusMap[trace.audit_status] || 'insufficient';

        setResult({
          patientId: trace.patient_id || payload.subjectId,
          conflictScore: trace.conflict_score,
          auditStatus: mappedStatus,
          rawAuditStatus: trace.audit_status,
          neuralPrediction: trace.neural_prediction,
          neuralConfidence: trace.neural_confidence,
          rules: Array.isArray(trace.rule_evaluations)
            ? mapRuleEvaluations(trace.rule_evaluations)
            : [],
          knowledgeCoverage: trace.knowledge_coverage,
          evidenceForMutant: trace.evidence_for_mutant,
          evidenceForWildtype: trace.evidence_for_wildtype,
          ambiguitySignal: trace.ambiguity_signal,
          rawConflictScore: trace.raw_conflict_score,
          evidenceForNeuralPred: trace.evidence_for_neural_pred,
          evidenceAgainstNeuralPred: trace.evidence_against_neural_pred,
          supportRuleIds: trace.support_rule_ids,
          oppositionRuleIds: trace.opposition_rule_ids,
          firedRuleIds: trace.fired_rule_ids,
          predicateActivations: trace.predicate_activations,
          derivedFacts: Array.isArray(trace.derived_facts) ? trace.derived_facts : undefined,
          hasMissingEvidence: trace.has_missing_evidence,
          missingPredicates: trace.missing_predicates,
          ns4Activation: trace.ns4_activation,
          ns4ReductionApplied: trace.ns4_reduction_applied,
          operatorConfig: trace.operator_config
            ? {
                t_norm: trace.operator_config.t_norm,
                t_conorm: trace.operator_config.t_conorm,
                enable_ns4: trace.operator_config.enable_ns4,
              }
            : undefined,
          demoDataFlag: false,
        });
      } catch (err) {
        if (reqId !== requestSeqRef.current) return;
        if (err instanceof DOMException && err.name === 'AbortError') {
          if (timedOut) {
            setError('Request timed out after 15 seconds. Please verify the backend is running and retry.');
          }
          return;
        }
        const msg =
          err instanceof Error
            ? err.message
            : 'Audit computation failed. Please check backend connectivity and input values.';
        setError(msg);
        console.error('Audit API error:', err);
      } finally {
        window.clearTimeout(timeoutId);
        if (reqId === requestSeqRef.current) {
          setLoading(false);
        }
      }
    },
    [mode]
  );

  // Handle case submission
  const handleCaseSubmit = useCallback(
    (features: PatientFeatures) => {
      setCaseData(features);
      computeAudit(features);
    },
    [computeAudit]
  );

  // Switch between demo and real mode
  const toggleMode = useCallback(() => {
    if (onToggleMode) {
      onToggleMode();
      return;
    }
    setMode((prev) => {
      const next = prev === 'real' ? 'demo' : 'real';
      const nextDemo = next === 'demo';
      setDemoDataFlag(nextDemo);
      setError(null);
      if (nextDemo) {
        const sample = demoCases[0]!;
        setCaseData(sample);
        setResult(buildDemoAuditResult(sample));
        setLastSubmittedFeatures(null);
      } else {
        setCaseData(null);
        setLastSubmittedFeatures(null);
        setResult(null);
      }
      return next;
    });
  }, [onToggleMode]);

  const handleLoadDemoCase = useCallback(
    (index: number) => {
      const selected = demoCases[index] || demoCases[0]!;
      setCaseData(selected);
      setFormAge(String(selected.age));
      setFormEnhFrac(String(selected.enhancingFraction));
      setFormNeuralPred(selected.neuralPred);
      setFormPMutant(String(selected.pMutant));
      setFormPWildtype(String(selected.pWildtype));
      setFormSubjectId(selected.subjectId || selected.id || 'DEMO-CASE');
      if (mode === 'demo') {
        setResult(buildDemoAuditResult(selected));
      }
    },
    [mode]
  );

  const handleRetry = useCallback(() => {
    if (lastSubmittedFeatures) {
      computeAudit(lastSubmittedFeatures);
    } else if (caseData) {
      computeAudit(caseData);
    }
  }, [lastSubmittedFeatures, caseData, computeAudit]);

  const batchPrioritizedCases = useMemo(() => {
    if (!result) return [];
    const cases = [result];
    const count = Math.max(1, Math.ceil((cases.length * budgetPercent) / 100));
    return [...cases]
      .sort((a, b) => b.conflictScore - a.conflictScore)
      .slice(0, count);
  }, [result, budgetPercent]);

  // --- Helper functions ---
  function getAuditLabel(status: AuditStatus, isDemo: boolean): string {
    const baseLabels: Record<AuditStatus, string> = {
      pass: 'AUDIT: PASSED',
      review: 'AUDIT: REVIEW',
      reject: 'AUDIT: FLAGGED',
      insufficient: 'NO EVIDENCE',
    };
    const base = baseLabels[status] || 'Unknown';
    return isDemo ? `${base} — DEMO` : base;
  }

  function RESULT_COLORS(status: AuditStatus | undefined): string {
    if (status === undefined) return '#64748b';
    const base = STATUS_COLORS[status];
    return base ? base.bg : '#64748b';
  }

  function getRecommendation(status: AuditStatus, conflictScore: number): string {
    if (status === 'insufficient') {
      return 'CAUTION / UNCOVERED REGIME (INSUFFICIENT DOMAIN KNOWLEDGE TO AUDIT)';
    }
    if (conflictScore < 0.25) {
      return 'LOW CONFLICT / CONCORDANT EVIDENCE (NEURAL PREDICTION SUPPORTED)';
    }
    if (conflictScore < 0.5) {
      return 'MODERATE CONFLICT (WEAK EVIDENCE SUPPORT — PROCEED WITH CAUTION)';
    }
    return 'FLAG FOR EXPERT CLINICAL REVIEW (HIGH CONFLICT: DOMAIN EVIDENCE OPPOSES PREDICTION)';
  }

  function getStatusLabel(status: AuditStatus): string {
    const labels: Record<AuditStatus, string> = {
      pass: 'Prediction aligns with literature; proceed with standard workflow.',
      review: 'Moderate conflict or ambiguous anatomy; manual inspection suggested.',
      reject: 'Severe conflict with medical literature; mandatory expert review required.',
      insufficient: 'Clinical data missing; auditor cannot evaluate prediction.',
    };
    return labels[status] || 'Unknown';
  }

  function getRuleContribution(rule: RuleEvaluation, res: AuditResult): string {
    if (!rule.active) return 'Inactive';
    if (res.supportRuleIds?.includes(rule.ruleId)) return 'Supports neural pred';
    if (res.oppositionRuleIds?.includes(rule.ruleId)) return 'Opposes neural pred';
    if (rule.hypothesis === 'AMBIGUOUS_MIXED_EVIDENCE') return 'Ambiguity signal';
    return 'Active';
  }

  const statusColor = RESULT_COLORS(result?.auditStatus);
  const conflictScoreVal = result?.conflictScore ?? 0;
  const circumference = 2 * Math.PI * 68;
  const dashOffset = circumference * (1 - Math.min(1, Math.max(0, conflictScoreVal)));

  const probSum = parseFloat(formPMutant) + parseFloat(formPWildtype);
  const showProbHint =
    !isNaN(probSum) && Math.abs(probSum - 1) > 0.02 && parseFloat(formPMutant) >= 0 && parseFloat(formPWildtype) >= 0;

  return (
    <div className="dashboard-root">
      {/* Unified Workstation Header */}
      <header className="dashboard-header">
        <div className="header-title-group">
          <div className="header-kicker">PHASE 8 INVESTIGATIONAL WORKSTATION</div>
          <h1 className="workstation-title">
            KGSA-NS Audit Dashboard
            <span className={`mode-badge ${demoDataFlag ? 'mode-badge-demo' : 'mode-badge-real'}`}>
              {demoDataFlag ? 'DEMO MODE' : 'REAL BACKEND'}
            </span>
          </h1>
          <p className="workstation-subtitle">
            {demoDataFlag
              ? 'Simulated local evaluation labeled DEMO — not processed by the backend'
              : 'Connected to FastAPI neurosymbolic audit pipeline (POST /api/audit)'}
          </p>
        </div>

        <div className="header-actions">
          {mode === 'real' && (
            <span className={`health-pill health-${backendHealth}`}>
              API: {backendHealth === 'ok' ? 'Connected' : backendHealth === 'unreachable' ? 'Unreachable' : 'Checking...'}
            </span>
          )}
          <Button variant="outline-light" size="sm" onClick={toggleMode}>
            {mode === 'real' ? 'Switch to Demo Mode' : 'Switch to Real Backend Mode'}
          </Button>
        </div>
      </header>

      {/* Main Content */}
      <main className="dashboard-main">
        {/* Loading Banner */}
        {loading && (
          <Alert variant="info">
            <Alert.Heading>Running Neurosymbolic Audit...</Alert.Heading>
            <div>
              Sending case payload to <code>{API_BASE_URL}/api/audit</code> and awaiting canonical{' '}
              <code>ReasoningTrace</code>.
            </div>
          </Alert>
        )}

        {/* Error Banner with Retry */}
        {error && (
          <Alert variant="danger">
            <Alert.Heading>Audit Request Failed</Alert.Heading>
            <div className="mb-2">{error}</div>
            <div className="d-flex gap-2">
              {lastSubmittedFeatures && (
                <Button variant="danger" size="sm" onClick={handleRetry} disabled={loading}>
                  Retry Audit
                </Button>
              )}
              <Button variant="outline-light" size="sm" onClick={() => setError(null)}>
                Dismiss
              </Button>
            </div>
          </Alert>
        )}

        {/* Demo Case Selector when in Demo Mode */}
        {demoDataFlag && (
          <Card className="demo-selector-card">
            <div className="d-flex justify-content-between align-items-center flex-wrap gap-2">
              <div>
                <div className="section-label text-warning">DEMO SAMPLES</div>
                <div className="text-xs text-muted">
                  Load a simulated case (labeled DEMO, independent of backend)
                </div>
              </div>
              <div className="d-flex gap-2 flex-wrap">
                <Button variant="outline-warning" size="sm" onClick={() => handleLoadDemoCase(0)}>
                  DEMO Case 1 (Age 62, Wildtype)
                </Button>
                <Button variant="outline-warning" size="sm" onClick={() => handleLoadDemoCase(1)}>
                  DEMO Case 2 (Age 35, Mutant)
                </Button>
              </div>
            </div>
          </Card>
        )}

        {/* Patient Ingestion Form */}
        <Card>
          <Card.Header className="d-flex justify-content-between align-items-center">
            <span>Patient Ingestion ({demoDataFlag ? 'DEMO' : 'Real Backend API'})</span>
            {result && (
              <Button
                variant="outline-secondary"
                size="sm"
                onClick={() => {
                  setResult(null);
                  setError(null);
                }}
              >
                Clear Results
              </Button>
            )}
          </Card.Header>
          <Card.Body>
            <Form
              noValidate
              onSubmit={(e) => {
                e.preventDefault();
                setError(null);
                setFieldErrors({});
                const age = parseFloat(formAge);
                const enhancingFraction = parseFloat(formEnhFrac);
                const pMutant = parseFloat(formPMutant);
                const pWildtype = parseFloat(formPWildtype);

                const nextFieldErrors: {
                  age?: string;
                  enhancingFraction?: string;
                  pMutant?: string;
                  pWildtype?: string;
                } = {};

                if (isNaN(age)) nextFieldErrors.age = 'Enter a valid number.';
                else if (age < 0 || age > 120) nextFieldErrors.age = 'Must be between 0 and 120.';

                if (isNaN(enhancingFraction)) nextFieldErrors.enhancingFraction = 'Enter a valid number.';
                else if (enhancingFraction < 0 || enhancingFraction > 1) {
                  nextFieldErrors.enhancingFraction = 'Must be between 0 and 1.';
                }

                if (isNaN(pMutant)) nextFieldErrors.pMutant = 'Enter a valid number.';
                else if (pMutant < 0 || pMutant > 1) nextFieldErrors.pMutant = 'Must be between 0 and 1.';

                if (isNaN(pWildtype)) nextFieldErrors.pWildtype = 'Enter a valid number.';
                else if (pWildtype < 0 || pWildtype > 1) nextFieldErrors.pWildtype = 'Must be between 0 and 1.';

                if (Object.keys(nextFieldErrors).length > 0) {
                  setFieldErrors(nextFieldErrors);
                  setResult(null);
                  if (
                    isNaN(age) ||
                    isNaN(enhancingFraction) ||
                    isNaN(pMutant) ||
                    isNaN(pWildtype)
                  ) {
                    setError('Validation error: Please enter valid numeric values for all fields.');
                  } else if (age < 0 || age > 120) {
                    setError('Validation error: Age must be between 0 and 120.');
                  } else {
                    setError(
                      'Validation error: Enhancing Fraction, P(mutant), and P(wildtype) must be between 0 and 1.'
                    );
                  }
                  return;
                }

                const features: PatientFeatures = {
                  subjectId: formSubjectId.trim() || 'CASE_001',
                  age,
                  enhancingFraction,
                  neuralPred: formNeuralPred,
                  pMutant,
                  pWildtype,
                };

                handleCaseSubmit(features);
              }}
            >
              <div className="form-grid-3col">
                <Form.Group controlId="formSubjectId">
                  <Form.Label>Subject ID</Form.Label>
                  <Form.Control
                    type="text"
                    name="subjectId"
                    value={formSubjectId}
                    onChange={(e) => setFormSubjectId(e.target.value)}
                    placeholder="e.g., CASE_001"
                  />
                </Form.Group>

                <Form.Group controlId="formAge">
                  <Form.Label>Age (years, 0–120)</Form.Label>
                  <Form.Control
                    type="number"
                    name="age"
                    className={fieldErrors.age ? 'is-invalid' : ''}
                    value={formAge}
                    onChange={(e) => {
                      setFormAge(e.target.value);
                      if (fieldErrors.age) setFieldErrors((prev) => ({ ...prev, age: undefined }));
                    }}
                    placeholder="e.g., 62"
                    required
                  />
                  {fieldErrors.age && <div className="field-error-text">{fieldErrors.age}</div>}
                </Form.Group>

                <Form.Group controlId="formEnhFrac">
                  <Form.Label>Enhancing Fraction [0–1]</Form.Label>
                  <Form.Control
                    type="number"
                    name="enhancingFraction"
                    step="0.01"
                    className={fieldErrors.enhancingFraction ? 'is-invalid' : ''}
                    value={formEnhFrac}
                    onChange={(e) => {
                      setFormEnhFrac(e.target.value);
                      if (fieldErrors.enhancingFraction) {
                        setFieldErrors((prev) => ({ ...prev, enhancingFraction: undefined }));
                      }
                    }}
                    placeholder="e.g., 0.48"
                    required
                  />
                  {fieldErrors.enhancingFraction && (
                    <div className="field-error-text">{fieldErrors.enhancingFraction}</div>
                  )}
                </Form.Group>

                <Form.Group controlId="formNeuralPred">
                  <Form.Label>Neural Prediction</Form.Label>
                  <Form.Select
                    name="neuralPred"
                    value={formNeuralPred}
                    onChange={(e) =>
                      setFormNeuralPred(e.target.value as 'IDH_mutant' | 'IDH_wildtype')
                    }
                    required
                  >
                    <option value="IDH_mutant">IDH Mutant</option>
                    <option value="IDH_wildtype">IDH Wildtype</option>
                  </Form.Select>
                </Form.Group>

                <Form.Group controlId="formPMutant">
                  <Form.Label>P(mutant) [0–1]</Form.Label>
                  <Form.Control
                    type="number"
                    name="pMutant"
                    step="0.0001"
                    className={fieldErrors.pMutant ? 'is-invalid' : ''}
                    value={formPMutant}
                    onChange={(e) => {
                      setFormPMutant(e.target.value);
                      if (fieldErrors.pMutant) setFieldErrors((prev) => ({ ...prev, pMutant: undefined }));
                    }}
                    placeholder="e.g., 0.0821"
                    required
                  />
                  {fieldErrors.pMutant && <div className="field-error-text">{fieldErrors.pMutant}</div>}
                </Form.Group>

                <Form.Group controlId="formPWildtype">
                  <Form.Label>P(wildtype) [0–1]</Form.Label>
                  <Form.Control
                    type="number"
                    name="pWildtype"
                    step="0.0001"
                    className={fieldErrors.pWildtype ? 'is-invalid' : ''}
                    value={formPWildtype}
                    onChange={(e) => {
                      setFormPWildtype(e.target.value);
                      if (fieldErrors.pWildtype) {
                        setFieldErrors((prev) => ({ ...prev, pWildtype: undefined }));
                      }
                    }}
                    placeholder="e.g., 0.9179"
                    required
                  />
                  {fieldErrors.pWildtype && (
                    <div className="field-error-text">{fieldErrors.pWildtype}</div>
                  )}
                </Form.Group>
              </div>

              <div className="form-actions">
                <Button type="submit" variant="primary" disabled={loading}>
                  {loading
                    ? 'Running Audit...'
                    : demoDataFlag
                      ? 'Run Simulated DEMO Audit'
                      : 'Run Neurosymbolic Audit (Backend API)'}
                </Button>
                {showProbHint && (
                  <span className="text-xs text-warning">
                    Note: P(mutant) + P(wildtype) = {probSum.toFixed(3)} (expected ≈ 1.000)
                  </span>
                )}
              </div>
            </Form>
          </Card.Body>
        </Card>

        {/* Empty / Ready prompt when in Real Mode with no result yet */}
        {!result && !loading && (
          <Card>
            <Card.Body className="text-sm text-muted">
              Ready for real backend audit. Verify or adjust the patient features above and click{' '}
              <strong>Run Neurosymbolic Audit (Backend API)</strong>.
            </Card.Body>
          </Card>
        )}

        {/* Audit Results Section — real or demo */}
        {result && (
          <Card className="results-card">
            <Card.Header className="d-flex justify-content-between align-items-center flex-wrap gap-2">
              <span>
                {result.demoDataFlag ? 'DEMO RESULTS — ' : 'BACKEND AUDIT RESULTS — '}
                {result.patientId}
              </span>
              <span
                className="status-pill"
                style={{
                  background: `rgba(${hexToRgb(statusColor)}, 0.16)`,
                  color: statusColor,
                  border: `1px solid rgba(${hexToRgb(statusColor)}, 0.4)`,
                }}
              >
                {getAuditLabel(result.auditStatus, result.demoDataFlag)}
              </span>
            </Card.Header>

            <Card.Body>
              {/* Primary Verdict: Score + Gauge side-by-side */}
              <div className="verdict-grid">
                <div className="verdict-summary">
                  <div className="metric-label">
                    AUDIT CONFLICT SCORE {result.demoDataFlag ? '(DEMO)' : ''}
                  </div>
                  <div className="primary-score tabular-nums" style={{ color: statusColor }}>
                    {result.conflictScore.toFixed(3)}
                    {result.demoDataFlag && <span className="demo-inline-tag">DEMO</span>}
                  </div>
                  <p className="text-xs text-muted mt-1 mb-3">
                    C ∈ [0, 1] · &lt;0.25 Concordant · 0.25–0.50 Review · ≥0.50 High Conflict
                  </p>

                  <Alert
                    variant={
                      result.auditStatus === 'insufficient'
                        ? 'info'
                        : result.auditStatus === 'pass'
                          ? 'success'
                          : result.auditStatus === 'review'
                            ? 'warning'
                            : 'danger'
                    }
                    className="mb-0"
                  >
                    <Alert.Heading>
                      {getRecommendation(result.auditStatus, result.conflictScore)}
                    </Alert.Heading>
                    <div className="text-sm">
                      {getStatusLabel(result.auditStatus)}
                      {result.demoDataFlag ? ' — DEMO' : ''}
                    </div>
                  </Alert>
                </div>

                {/* Conflict Gauge */}
                <div className="gauge-panel">
                  <div className="metric-label mb-2">
                    CONFLICT GAUGE {result.demoDataFlag ? '(DEMO)' : ''}
                  </div>
                  <div className="gauge-container">
                    <svg width="168" height="168" viewBox="0 0 168 168">
                      <circle
                        cx="84"
                        cy="84"
                        r="68"
                        fill="none"
                        stroke={conflictScoreVal === 0 && result.auditStatus === 'pass' ? 'rgba(16, 185, 129, 0.28)' : '#242e42'}
                        strokeWidth="11"
                      />
                      <circle
                        cx="84"
                        cy="84"
                        r="68"
                        fill="none"
                        stroke={statusColor}
                        strokeWidth="11"
                        strokeLinecap="round"
                        strokeDasharray={circumference}
                        strokeDashoffset={dashOffset}
                        transform="rotate(-90 84 84)"
                      />
                      {/* 0.35 threshold marker (126 deg from top) */}
                      <line
                        x1="84"
                        y1="10"
                        x2="84"
                        y2="22"
                        stroke="#94a3b8"
                        strokeWidth="1.5"
                        transform="rotate(126 84 84)"
                      />
                      <text
                        x="84"
                        y={result.demoDataFlag ? '78' : '86'}
                        textAnchor="middle"
                        dominantBaseline="middle"
                        fontSize="24"
                        fontWeight="700"
                        fill="#f1f5f9"
                      >
                        {result.conflictScore.toFixed(3)}
                      </text>
                      {result.demoDataFlag && (
                        <text
                          x="84"
                          y="104"
                          textAnchor="middle"
                          fontSize="10"
                          fontWeight="700"
                          fill="#fbbf24"
                        >
                          DEMO
                        </text>
                      )}
                    </svg>
                  </div>
                  <div className="gauge-scale">
                    <span>0.00 Concordant</span>
                    <span>0.35 Ambiguous</span>
                    <span>1.00 Conflict</span>
                  </div>
                </div>
              </div>

              {/* Neural vs Symbolic Evidence Breakdown */}
              <div className="metrics-grid mt-4">
                <div className="metric-tile">
                  <div className="metric-label">NEURAL PREDICTION</div>
                  <div className="metric-value tabular-nums">
                    {formatNeuralPredLabel(result.neuralPrediction)}
                  </div>
                  <div className="metric-sub tabular-nums">
                    Confidence: {formatMetric(result.neuralConfidence)}
                  </div>
                </div>

                <div className="metric-tile">
                  <div className="metric-label">EVIDENCE FOR MUTANT</div>
                  <div className="metric-value tabular-nums text-info">
                    {formatMetric(result.evidenceForMutant)}
                  </div>
                  <div className="metric-sub">
                    NS1 symbolic support
                  </div>
                </div>

                <div className="metric-tile">
                  <div className="metric-label">EVIDENCE FOR WILDTYPE</div>
                  <div className="metric-value tabular-nums text-info">
                    {formatMetric(result.evidenceForWildtype)}
                  </div>
                  <div className="metric-sub">
                    NS2 symbolic support
                  </div>
                </div>

                <div className="metric-tile">
                  <div className="metric-label">AMBIGUITY SIGNAL (NS3)</div>
                  <div className="metric-value tabular-nums text-warning">
                    {formatMetric(result.ambiguitySignal)}
                  </div>
                  <div className="metric-sub">
                    Mixed evidence
                  </div>
                </div>
              </div>

              {/* Knowledge Coverage + Trace Metadata */}
              <div className="coverage-block mt-3">
                <div className="d-flex justify-content-between align-items-center mb-1">
                  <span className="metric-label">
                    KNOWLEDGE COVERAGE {result.demoDataFlag ? '(DEMO)' : ''}
                  </span>
                  <span className="text-sm font-medium tabular-nums">
                    {formatMetric(result.knowledgeCoverage)}
                  </span>
                </div>
                {typeof result.knowledgeCoverage === 'number' && Number.isFinite(result.knowledgeCoverage) && (
                  <ProgressBar now={result.knowledgeCoverage * 100} />
                )}

                {(result.rawAuditStatus || result.ns4ReductionApplied || result.hasMissingEvidence || result.operatorConfig) && (
                  <div className="trace-meta-row mt-2">
                    {result.rawAuditStatus && (
                      <span>
                        Backend Status: <code>{result.rawAuditStatus}</code>
                      </span>
                    )}
                    {result.rawConflictScore !== undefined && (
                      <span>
                        Raw Conflict: <code className="tabular-nums">{formatMetric(result.rawConflictScore)}</code>
                      </span>
                    )}
                    {result.ns4Activation !== undefined && (
                      <span>
                        NS4: <code className="tabular-nums">{formatMetric(result.ns4Activation)}</code>
                        {result.ns4ReductionApplied ? ' (reduced)' : ''}
                      </span>
                    )}
                    {result.hasMissingEvidence && (
                      <span className="text-warning">
                        Missing predicates: {result.missingPredicates?.join(', ') || 'Yes'}
                      </span>
                    )}
                    {result.operatorConfig && (
                      <span>
                        Operators: <code>{result.operatorConfig.t_norm}</code> /{' '}
                        <code>{result.operatorConfig.t_conorm}</code>
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* Rule Evaluations Table */}
              <details className="mt-4" open>
                <summary className="section-summary">
                  Rule Evaluations {result.demoDataFlag ? '(DEMO) ' : ''}(NS1–NS3)
                </summary>
                <div className="table-wrap mt-2">
                  <table className="data-table rule-table">
                    <thead>
                      <tr>
                        <th>Rule</th>
                        <th>Conclusion</th>
                        <th>Status</th>
                        <th className="text-right">Activation (<span className="no-uppercase">α</span>)</th>
                        <th>Antecedents</th>
                        <th>Contribution</th>
                      </tr>
                    </thead>
                    <tbody>
                      {result.rules.map((rule, i) => {
                        const antEntries = rule.antecedents
                          ? Object.entries(rule.antecedents)
                          : [
                              ...(rule.young !== undefined ? [['YoungAge', rule.young]] : []),
                              ...(rule.old !== undefined ? [['OldAge', rule.old]] : []),
                              ...(rule.lowEnh !== undefined ? [['LowEnh', rule.lowEnh]] : []),
                              ...(rule.highEnh !== undefined ? [['HighEnh', rule.highEnh]] : []),
                            ];
                        const contribution = getRuleContribution(rule, result);
                        return (
                          <tr key={i}>
                            <td data-label="Rule" className="font-medium">{rule.ruleId}</td>
                            <td data-label="Conclusion">{HYPOTHESIS_LABELS[rule.hypothesis] || rule.hypothesis}</td>
                            <td data-label="Status">
                              <span className={`rule-state ${rule.active ? 'rule-fired' : 'rule-inactive'}`}>
                                {rule.active ? 'FIRED' : 'INACTIVE'}
                              </span>
                            </td>
                            <td data-label="Activation (α)" className="text-right tabular-nums">
                              {rule.product.toFixed(3)}
                            </td>
                            <td data-label="Antecedents" className="text-xs text-muted tabular-nums">
                              {antEntries.length > 0
                                ? antEntries
                                    .map(([k, v]) => `${k}: ${Number(v).toFixed(3)}`)
                                    .join(', ')
                                : '—'}
                            </td>
                            <td data-label="Contribution" className="text-xs">
                              <span
                                className={
                                  contribution.includes('Opposes')
                                    ? 'text-danger'
                                    : contribution.includes('Supports')
                                      ? 'text-success'
                                      : contribution.includes('Ambiguity')
                                        ? 'text-warning'
                                        : 'text-muted'
                                }
                              >
                                {contribution}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                {result.demoDataFlag && (
                  <p className="mt-2 mb-0 text-xs text-muted">
                    Rules computed via simulated local predicates (DEMO mode). Real backend mode uses the
                    frozen KGSA-NS pipeline.
                  </p>
                )}
              </details>

              {/* Canonical ReasoningTrace Details (Real Backend) */}
              {(result.predicateActivations || result.derivedFacts || result.firedRuleIds) && (
                <details className="mt-3">
                  <summary className="section-summary">
                    Reasoning Trace Details ({result.demoDataFlag ? 'DEMO' : 'Backend'})
                  </summary>
                  <div className="subpanel mt-2 text-xs">
                    {result.firedRuleIds && (
                      <div className="trace-section">
                        <div className="metric-label mb-1">Fired Rules</div>
                        <div className="d-flex flex-wrap gap-2">
                          {result.firedRuleIds.length > 0 ? (
                            result.firedRuleIds.map((rid) => (
                              <span key={rid} className="rule-state rule-fired">
                                {rid}
                              </span>
                            ))
                          ) : (
                            <span className="text-muted">None</span>
                          )}
                        </div>
                      </div>
                    )}
                    {result.predicateActivations && (
                      <div className="trace-section">
                        <div className="metric-label mb-1">Predicate Activations</div>
                        <div className="trace-kv-grid">
                          {Object.entries(result.predicateActivations)
                            .filter(([k]) => !k.includes(':'))
                            .map(([k, v]) => (
                              <div key={k} className="trace-kv-item">
                                <span className="text-muted">{k}</span>
                                <code className="tabular-nums">{formatMetric(v)}</code>
                              </div>
                            ))}
                        </div>
                      </div>
                    )}
                    {result.derivedFacts && result.derivedFacts.length > 0 && (
                      <div className="trace-section">
                        <div className="metric-label mb-1">Derived Facts</div>
                        <div className="trace-facts-list">
                          {result.derivedFacts.map((f, idx) => (
                            <div key={idx} className="trace-kv-item">
                              <span>
                                {f.predicate ? HYPOTHESIS_LABELS[f.predicate] || f.predicate : 'Fact'}{' '}
                                {f.predicate && <code className="ml-1">{f.predicate}</code>}
                              </span>
                              <code className="tabular-nums">{formatMetric(f.value)}</code>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </details>
              )}

              {/* Batch Triage Section */}
              <div className="subpanel mt-4">
                <div className="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-2">
                  <span className="section-label">
                    BATCH TRIAGE {result.demoDataFlag ? '(DEMO)' : ''}
                  </span>
                  <span className="text-xs text-muted tabular-nums">
                    Review budget: <strong>{budgetPercent}%</strong>
                  </span>
                </div>

                <Form.Group controlId="budgetSlider" className="mb-3">
                  <Form.Range
                    min={5}
                    max={30}
                    step={5}
                    value={budgetPercent}
                    onChange={(e) => setBudgetPercent(Number(e.target.value))}
                  />
                  <div className="d-flex justify-content-between text-xs text-muted">
                    <span>5%</span>
                    <span>15%</span>
                    <span>30%</span>
                  </div>
                </Form.Group>

                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Patient</th>
                        <th className="text-right">Conflict Score</th>
                        <th>Priority Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {batchPrioritizedCases.map((caseItem, i) => (
                        <tr key={i}>
                          <td>{caseItem.patientId}</td>
                          <td className="text-right font-medium tabular-nums">
                            {caseItem.conflictScore.toFixed(3)}
                          </td>
                          <td>
                            <span
                              className={
                                caseItem.auditStatus === 'reject'
                                  ? 'text-danger font-medium'
                                  : caseItem.auditStatus === 'review'
                                    ? 'text-warning font-medium'
                                    : caseItem.auditStatus === 'pass'
                                      ? 'text-success font-medium'
                                      : 'text-info font-medium'
                              }
                            >
                              {caseItem.auditStatus.toUpperCase()}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </Card.Body>
          </Card>
        )}
      </main>
    </div>
  );
}

// --- Helper functions ---
function formatNeuralPredLabel(pred: string | undefined | null): string {
  if (!pred) return 'Not available';
  if (pred === 'IDH_mutant') return 'IDH Mutant';
  if (pred === 'IDH_wildtype') return 'IDH Wildtype';
  return pred;
}

function formatMetric(val: number | undefined | null, decimals = 3): string {
  return typeof val === 'number' && Number.isFinite(val) ? val.toFixed(decimals) : 'Not available';
}

function hexToRgb(hex: string): [number, number, number] {
  const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  return result
    ? [
        parseInt(result[1] || '64', 16),
        parseInt(result[2] || '64', 16),
        parseInt(result[3] || '64', 16),
      ]
    : [100, 100, 100];
}

export default AuditDashboard;

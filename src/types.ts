export interface Argument {
  role: 'pro' | 'contra';
  content: string;
  confidence: number;
  sources?: string[];
}

export interface Verdict {
  decision: 'verdadeiro' | 'falso' | 'inconclusivo';
  confidence: number;
  reasoning: string;
  summary: string;
}

export interface DebateRound {
  round: number;
  phase: 'opening' | 'rebuttal' | 'closing';
  pro: string;
  contra: string;
}

export interface DebateRecord {
  id: string;
  timestamp: string;
  claim: string;
  rounds: DebateRound[];
  proArgument: Argument;
  contraArgument: Argument;
  verdict: Verdict;
  durationSeconds?: number;
  metadata?: Record<string, unknown>;
}

export interface DatasetEntry extends DebateRecord {
  humanFeedback?: {
    correct: boolean;
    notes?: string;
    reviewedAt?: string;
  };
}

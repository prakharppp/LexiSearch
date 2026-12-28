export type LegalDocumentType =
  | 'judgment'
  | 'statute'
  | 'contract'
  | 'regulation'
  | 'brief'
  | 'other';

export type ProcessingStatus =
  | 'uploaded'
  | 'extracting'
  | 'chunking'
  | 'indexing'
  | 'ready'
  | 'failed';

export interface User {
  id: string;
  name: string;
  email: string;
  role: 'researcher' | 'admin';
  organization?: string;
  lastLoginAt?: string;
  createdAt: string;
}

export interface AuthResponse {
  user: User;
  token: string;
}

export interface ReadinessResponse {
  status: 'ready' | 'degraded';
  database: { status: string };
  engines: {
    searchBackend: 'local' | 'elasticsearch';
    vectorBackend: 'local' | 'milvus';
    pdfProcessorMode: 'local' | 'python-service';
    geminiConfigured: boolean;
    geminiModel: string;
    embeddingModel: string;
    embeddingDimensions: number;
  };
  disclaimer: string;
}

export interface ImportantSection {
  heading: string;
  pageNumber: number;
  snippet: string;
}

export interface DocumentIntelligence {
  summary?: string;
  keyConcepts: string[];
  importantSections: ImportantSection[];
  statutesReferenced: string[];
  parties: string[];
  analysisMode: 'extractive' | 'gemini';
  analyzedAt?: string;
}

export interface DocumentPage {
  pageNumber: number;
  text: string;
  charCount: number;
}

export interface LegalDocumentSummary {
  _id?: string;
  id?: string;
  title: string;
  originalFilename: string;
  fileSizeBytes: number;
  documentType: LegalDocumentType;
  jurisdiction?: string;
  court?: string;
  caseCitation?: string;
  decisionDate?: string;
  processingStatus: ProcessingStatus;
  processingError?: string;
  indexStatus: {
    lexical: 'pending' | 'indexed' | 'failed';
    vector: 'pending' | 'indexed' | 'failed';
  };
  pageCount: number;
  wordCount: number;
  chunkCount: number;
  intelligence: DocumentIntelligence;
  createdAt: string;
  updatedAt?: string;
}

export interface LegalDocumentDetail extends LegalDocumentSummary {
  pages: DocumentPage[];
}

export interface DocumentChunkItem {
  _id: string;
  documentId: string;
  chunkIndex: number;
  pageNumber: number;
  pageStart: number;
  pageEnd: number;
  sectionHeading?: string;
  text: string;
  tokenEstimate: number;
}

export interface DocumentComparisonResponse {
  documents: Array<{
    id: string;
    title: string;
    documentType: LegalDocumentType;
    pageCount: number;
    wordCount: number;
    keyConcepts: string[];
    statutesReferenced: string[];
    summary?: string;
  }>;
  sharedConcepts: string[];
  sharedStatutes: string[];
  exactSharedConcepts?: string[];
  exactSharedStatutes?: string[];
  semanticSharedThemes?: string[];
  uniqueConceptsByDoc: Record<string, string[]>;
  analysisMode: 'extractive' | 'gemini';
  aiComparison?: {
    executiveSummary: string;
    sharedLegalThemes: string[];
    keyDifferences: Array<{ dimension: string; comparison: string }>;
    sharedStatutes: string[];
    risksOrGaps: string[];
  };
  model?: string;
  latencyMs?: number;
  disclaimer: string;
}

export type SearchMode = 'hybrid' | 'keyword' | 'semantic';

export interface HybridSearchResultItem {
  chunkId: string;
  documentId: string;
  documentTitle: string;
  documentType: string;
  jurisdiction?: string;
  pageNumber: number;
  pageStart: number;
  pageEnd: number;
  sectionHeading?: string;
  text: string;
  highlight: string;
  hybridScore: number;
  lexicalScore?: number;
  semanticScore?: number;
  matchedBy: Array<'keyword' | 'semantic'>;
}

export interface HybridSearchResponse {
  query: string;
  requestedMode: SearchMode;
  effectiveMode: SearchMode | 'lexical-fallback';
  engines: {
    keywordBackend: 'local-bm25' | 'elasticsearch';
    vectorBackend: 'local-mongo-vector' | 'milvus';
  };
  notice?: string;
  results: HybridSearchResultItem[];
}

export interface VerifiedCitation {
  citationId: string;
  chunkId: string;
  documentId: string;
  documentTitle: string;
  pageNumber: number;
  pageStart?: number;
  pageEnd?: number;
  sectionHeading?: string;
  quote: string;
  fullExcerpt?: string;
  quoteMatchMethod?: 'exact' | 'normalized' | 'token-overlap';
  verificationScope?: 'quote-only';
  relevanceReason: string;
  verified: boolean;
}

export interface CitationVerificationSummary {
  totalProposed: number;
  verifiedCount: number;
  rejectedCount: number;
  verificationNote?: string;
}

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  citations?: VerifiedCitation[];
  verificationSummary?: CitationVerificationSummary;
  insufficientEvidence?: boolean;
  confidenceNote?: string;
  retrievedChunkCount?: number;
  model?: string;
  totalTokens?: number;
  latencyMs?: number;
  createdAt: string;
}

export interface AskResponse {
  conversationId: string;
  title: string;
  answer: string;
  insufficientEvidence: boolean;
  confidenceNote: string;
  citations: VerifiedCitation[];
  verificationSummary: CitationVerificationSummary;
  retrievedPassages: Array<{
    chunkId: string;
    documentId: string;
    documentTitle: string;
    pageNumber: number;
    pageStart: number;
    pageEnd: number;
    sectionHeading?: string;
    text: string;
    hybridScore: number;
  }>;
  model: string;
  totalTokens?: number;
  latencyMs?: number;
  disclaimer: string;
}

export interface ConversationListItem {
  id: string;
  title: string;
  documentIds: string[];
  messageCount: number;
  lastMessagePreview: string;
  updatedAt: string;
  createdAt: string;
}

export interface ConversationDetail {
  id: string;
  title: string;
  documentIds: string[];
  messages: ChatMessage[];
  createdAt: string;
  updatedAt: string;
  disclaimer: string;
}

export interface DashboardSummary {
  overview: {
    totalDocuments: number;
    readyDocuments: number;
    failedDocuments: number;
    totalPages: number;
    totalWords: number;
    totalChunks: number;
    totalConversations: number;
    totalSearches: number;
    totalAiQuestions: number;
    lexicalIndexedDocuments: number;
    vectorIndexedDocuments: number;
  };
  breakdown: {
    byDocumentType: Record<string, number>;
    byProcessingStatus: Record<string, number>;
    byActivityType: Record<string, number>;
  };
  recentDocuments: Array<{
    id: string;
    title: string;
    documentType: LegalDocumentType;
    processingStatus: ProcessingStatus;
    indexStatus: { lexical: string; vector: string };
    pageCount: number;
    chunkCount: number;
    createdAt: string;
  }>;
  recentSearches: Array<{
    id: string;
    queryText: string;
    summary: string;
    metadata?: { effectiveMode?: string; resultCount?: number };
    createdAt: string;
  }>;
  recentActivity: Array<{
    id: string;
    actionType: string;
    summary: string;
    queryText?: string;
    createdAt: string;
  }>;
  runtimeStatus: {
    searchBackend: 'local' | 'elasticsearch';
    vectorBackend: 'local' | 'milvus';
    pdfProcessorMode: 'local' | 'python-service';
    geminiConfigured: boolean;
    geminiModel: string;
    embeddingModel: string;
  };
}

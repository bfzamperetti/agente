import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import type { DatasetEntry } from './types.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA_DIR = join(__dirname, '..', 'data');
const DATASET_PATH = join(DATA_DIR, 'dataset.json');

export function ensureDataDir(): void {
  if (!existsSync(DATA_DIR)) {
    mkdirSync(DATA_DIR, { recursive: true });
  }
}

export function loadDataset(): DatasetEntry[] {
  ensureDataDir();
  if (!existsSync(DATASET_PATH)) {
    return [];
  }
  const data = readFileSync(DATASET_PATH, 'utf-8');
  return JSON.parse(data);
}

export function saveDataset(dataset: DatasetEntry[]): void {
  ensureDataDir();
  writeFileSync(DATASET_PATH, JSON.stringify(dataset, null, 2), 'utf-8');
}

export function addEntry(entry: DatasetEntry): void {
  const dataset = loadDataset();
  dataset.push(entry);
  saveDataset(dataset);
}

export function generateId(): string {
  return `debate_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
}

export function getStats(): {
  total: number;
  verdadeiro: number;
  falso: number;
  inconclusivo: number;
  reviewed: number;
} {
  const dataset = loadDataset();
  return {
    total: dataset.length,
    verdadeiro: dataset.filter(e => e.verdict.decision === 'verdadeiro').length,
    falso: dataset.filter(e => e.verdict.decision === 'falso').length,
    inconclusivo: dataset.filter(e => e.verdict.decision === 'inconclusivo').length,
    reviewed: dataset.filter(e => e.humanFeedback?.correct !== undefined).length,
  };
}

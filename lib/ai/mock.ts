import type { AIAnalysisResponse, AIMode, SpeechLanguage } from '@/types';

const MOCKS: Record<SpeechLanguage, Record<AIMode, Omit<AIAnalysisResponse, 'mode' | 'timestamp'>>> = {
  ar: {
    scene: { text: 'أمامك ممر مضاء، وعلى يمينك باب مفتوح، وعلى يسارك طاولة.', priority: 'normal', confidence: 0.9, objects: ['ممر', 'باب', 'طاولة'] },
    obstacle: { text: 'تحذير: كرسي على بعد ثلاث خطوات أمامك. تحرك قليلاً إلى اليمين.', priority: 'warning', confidence: 0.88, objects: ['كرسي'] },
    ocr: { text: 'اللافتة مكتوب عليها: مخرج الطوارئ.', priority: 'info', confidence: 0.93, objects: ['لافتة'] },
    currency: { text: 'ورقة نقدية من فئة مائة جنيه مصري.', priority: 'info', confidence: 0.92, objects: ['100 جنيه'] },
    general: { text: 'غرفة معيشة فيها أريكة وطاولة ونافذة.', priority: 'normal', confidence: 0.85, objects: ['أريكة', 'طاولة', 'نافذة'] },
  },
  en: {
    scene: { text: 'A lit hallway ahead, an open door on your right and a table on your left.', priority: 'normal', confidence: 0.9, objects: ['hallway', 'door', 'table'] },
    obstacle: { text: 'Warning: a chair three steps ahead. Move slightly to the right.', priority: 'warning', confidence: 0.88, objects: ['chair'] },
    ocr: { text: 'The sign reads: Emergency exit.', priority: 'info', confidence: 0.93, objects: ['sign'] },
    currency: { text: 'A one hundred Egyptian pound banknote.', priority: 'info', confidence: 0.92, objects: ['100 EGP'] },
    general: { text: 'A living room with a sofa, a table and a window.', priority: 'normal', confidence: 0.85, objects: ['sofa', 'table', 'window'] },
  },
};

export function mockAnalysis(mode: AIMode, language: SpeechLanguage): AIAnalysisResponse {
  return { ...MOCKS[language][mode], mode, timestamp: Date.now(), model: 'demo', latencyMs: 0 };
}

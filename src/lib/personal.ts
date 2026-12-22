import { z } from 'zod';

export const personalities = ['Default','Professional','Friendly','Casual','Direct','Creative','Technical','Humorous','Custom'] as const;
export const traits = {
  length:['Concise','Balanced','Detailed'],
  formality:['Casual','Balanced','Formal'],
  enthusiasm:['Low','Moderate','High'],
  humor:['None','Moderate','High'],
  emoji:['None','Moderate','High'],
  technicalDetail:['Beginner-friendly','Balanced','Advanced'],
  conversation:['Conversational','Balanced','Structured'],
  creativity:['Literal','Balanced','Imaginative'],
  explanationDepth:['Overview','Balanced','Step-by-step'],
} as const;
export const categories = ['name','interest','hobby','topic','communication','learning','language','project','goal','explicit'] as const;
export const personalSchema = z.object({
  personality:z.enum(personalities).optional(),
  traits:z.object({
    length:z.enum(traits.length),formality:z.enum(traits.formality),enthusiasm:z.enum(traits.enthusiasm),
    humor:z.enum(traits.humor),emoji:z.enum(traits.emoji),technicalDetail:z.enum(traits.technicalDetail),
    conversation:z.enum(traits.conversation),creativity:z.enum(traits.creativity),explanationDepth:z.enum(traits.explanationDepth),
  }).partial().strict().optional(),
  about:z.string().max(1200).optional(),
  guidance:z.string().max(1200).optional(),
  instructionsEnabled:z.boolean().optional(),
  memoryEnabled:z.boolean().optional(),
  historyEnabled:z.boolean().optional(),
}).strict();
export type Personal = z.infer<typeof personalSchema>;
export type Memory = {key:string;category:typeof categories[number];value:string;source:string|null;updatedAt:string};

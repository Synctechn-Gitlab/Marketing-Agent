import { z } from 'zod';

export const projectSchema = z.object({
  project_name: z.string().min(1, 'Project name is required'),
  website_url: z.string().url('Must be a valid URL'),
  target_region: z.string().min(1, 'Target region is required'),
  target_language: z.string().min(1, 'Target language is required'),
});

export const projectUpdateSchema = projectSchema.partial().extend({
  status: z.string().optional(),
});

export function normalizeDomain(urlStr) {
  try {
    const url = new URL(urlStr);
    return url.hostname.replace(/^www\./, '');
  } catch (error) {
    return '';
  }
}

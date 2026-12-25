import { joinBase } from './posts';

export const withBase = (path: string) => joinBase(import.meta.env.BASE_URL, path);

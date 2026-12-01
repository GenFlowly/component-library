import { createContext } from 'react';

/**
 * The agent editor's right dock. A step's side panel (its working rules as
 * text) renders into it when the editor has one, else in place.
 */
export const EditorDockContext = createContext<HTMLElement | null>(null);

import { LanguageDescription } from '@codemirror/language';
import { languages } from './codeLanguages';

// jest.setup.js mocks these for the editor's own tests; matching names needs the real ones.
jest.unmock('@codemirror/state');
jest.unmock('@codemirror/view');

const find = (name: string) =>
  LanguageDescription.matchLanguageName(languages, name, true);

describe('codeLanguages', () => {
  test('keeps the languages chat responses highlight, by name and alias', () => {
    [
      'javascript',
      'ts',
      'tsx',
      'python',
      'json',
      'yaml',
      'sql',
      'shell',
      'bash',
      'go',
      'rust',
      'java',
      'cpp',
      'c#',
      'ruby',
      'kotlin',
      'swift',
      'diff',
      'markdown',
    ].forEach(name => expect(find(name)).toBeTruthy());
  });

  test('leaves out the long tail, so it never ships in the bundle', () => {
    ['fortran', 'vhdl', 'brainfuck', 'cobol', 'haskell'].forEach(name =>
      expect(find(name)).toBeNull()
    );
    expect(languages).toHaveLength(32);
  });
});

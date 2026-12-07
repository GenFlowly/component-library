/**
 * The languages the markdown editor highlights in code fences: the subset
 * of @codemirror/language-data that chat responses also highlight (lowlight's
 * common set), with language-data's own definitions. The webpack build points
 * @codemirror/language-data here, so the other languages stay out of the
 * library bundle (UA-85).
 */
import {
  LanguageDescription,
  LanguageSupport,
  StreamLanguage,
} from '@codemirror/language';
import type { StreamParser } from '@codemirror/language';

function legacy(parser: StreamParser<unknown>): LanguageSupport {
  return new LanguageSupport(StreamLanguage.define(parser));
}

function sql(dialectName: 'StandardSQL'): Promise<LanguageSupport> {
  return import('@codemirror/lang-sql').then(m =>
    m.sql({ dialect: m[dialectName] })
  );
}

export const languages: LanguageDescription[] = [
  LanguageDescription.of({
    name: 'C',
    extensions: ['c', 'h', 'ino'],
    load() {
      return import('@codemirror/lang-cpp').then(m => m.cpp());
    },
  }),
  LanguageDescription.of({
    name: 'C++',
    alias: ['cpp'],
    extensions: ['cpp', 'c++', 'cc', 'cxx', 'hpp', 'h++', 'hh', 'hxx'],
    load() {
      return import('@codemirror/lang-cpp').then(m => m.cpp());
    },
  }),
  LanguageDescription.of({
    name: 'CSS',
    extensions: ['css'],
    load() {
      return import('@codemirror/lang-css').then(m => m.css());
    },
  }),
  LanguageDescription.of({
    name: 'Go',
    extensions: ['go'],
    load() {
      return import('@codemirror/lang-go').then(m => m.go());
    },
  }),
  LanguageDescription.of({
    name: 'Java',
    extensions: ['java'],
    load() {
      return import('@codemirror/lang-java').then(m => m.java());
    },
  }),
  LanguageDescription.of({
    name: 'JavaScript',
    alias: ['ecmascript', 'js', 'node'],
    extensions: ['js', 'mjs', 'cjs'],
    load() {
      return import('@codemirror/lang-javascript').then(m => m.javascript());
    },
  }),
  LanguageDescription.of({
    name: 'JSON',
    alias: ['json5'],
    extensions: ['json', 'map'],
    load() {
      return import('@codemirror/lang-json').then(m => m.json());
    },
  }),
  LanguageDescription.of({
    name: 'JSX',
    extensions: ['jsx'],
    load() {
      return import('@codemirror/lang-javascript').then(m =>
        m.javascript({ jsx: true })
      );
    },
  }),
  LanguageDescription.of({
    name: 'LESS',
    extensions: ['less'],
    load() {
      return import('@codemirror/lang-less').then(m => m.less());
    },
  }),
  LanguageDescription.of({
    name: 'Markdown',
    extensions: ['md', 'markdown', 'mkd'],
    load() {
      return import('@codemirror/lang-markdown').then(m => m.markdown());
    },
  }),
  LanguageDescription.of({
    name: 'PHP',
    extensions: ['php', 'php3', 'php4', 'php5', 'php7', 'phtml'],
    load() {
      return import('@codemirror/lang-php').then(m => m.php());
    },
  }),
  LanguageDescription.of({
    name: 'Python',
    extensions: ['BUILD', 'bzl', 'py', 'pyw'],
    filename: /^(BUCK|BUILD)$/,
    load() {
      return import('@codemirror/lang-python').then(m => m.python());
    },
  }),
  LanguageDescription.of({
    name: 'Rust',
    extensions: ['rs'],
    load() {
      return import('@codemirror/lang-rust').then(m => m.rust());
    },
  }),
  LanguageDescription.of({
    name: 'SCSS',
    extensions: ['scss'],
    load() {
      return import('@codemirror/lang-sass').then(m => m.sass());
    },
  }),
  LanguageDescription.of({
    name: 'SQL',
    extensions: ['sql'],
    load() {
      return sql('StandardSQL');
    },
  }),
  LanguageDescription.of({
    name: 'TSX',
    extensions: ['tsx'],
    load() {
      return import('@codemirror/lang-javascript').then(m =>
        m.javascript({ jsx: true, typescript: true })
      );
    },
  }),
  LanguageDescription.of({
    name: 'TypeScript',
    alias: ['ts'],
    extensions: ['ts', 'mts', 'cts'],
    load() {
      return import('@codemirror/lang-javascript').then(m =>
        m.javascript({ typescript: true })
      );
    },
  }),
  LanguageDescription.of({
    name: 'WebAssembly',
    extensions: ['wat', 'wast'],
    load() {
      return import('@codemirror/lang-wast').then(m => m.wast());
    },
  }),
  LanguageDescription.of({
    name: 'XML',
    alias: ['rss', 'wsdl', 'xsd'],
    extensions: ['xml', 'xsl', 'xsd', 'svg'],
    load() {
      return import('@codemirror/lang-xml').then(m => m.xml());
    },
  }),
  LanguageDescription.of({
    name: 'YAML',
    alias: ['yml'],
    extensions: ['yaml', 'yml'],
    load() {
      return import('@codemirror/lang-yaml').then(m => m.yaml());
    },
  }),
  LanguageDescription.of({
    name: 'C#',
    alias: ['csharp', 'cs'],
    extensions: ['cs'],
    load() {
      return import('@codemirror/legacy-modes/mode/clike').then(m =>
        legacy(m.csharp)
      );
    },
  }),
  LanguageDescription.of({
    name: 'diff',
    extensions: ['diff', 'patch'],
    load() {
      return import('@codemirror/legacy-modes/mode/diff').then(m =>
        legacy(m.diff)
      );
    },
  }),
  LanguageDescription.of({
    name: 'Kotlin',
    extensions: ['kt', 'kts'],
    load() {
      return import('@codemirror/legacy-modes/mode/clike').then(m =>
        legacy(m.kotlin)
      );
    },
  }),
  LanguageDescription.of({
    name: 'Lua',
    extensions: ['lua'],
    load() {
      return import('@codemirror/legacy-modes/mode/lua').then(m =>
        legacy(m.lua)
      );
    },
  }),
  LanguageDescription.of({
    name: 'Objective-C',
    alias: ['objective-c', 'objc'],
    extensions: ['m'],
    load() {
      return import('@codemirror/legacy-modes/mode/clike').then(m =>
        legacy(m.objectiveC)
      );
    },
  }),
  LanguageDescription.of({
    name: 'Perl',
    extensions: ['pl', 'pm'],
    load() {
      return import('@codemirror/legacy-modes/mode/perl').then(m =>
        legacy(m.perl)
      );
    },
  }),
  LanguageDescription.of({
    name: 'Properties files',
    alias: ['ini', 'properties'],
    extensions: ['properties', 'ini', 'in'],
    load() {
      return import('@codemirror/legacy-modes/mode/properties').then(m =>
        legacy(m.properties)
      );
    },
  }),
  LanguageDescription.of({
    name: 'R',
    alias: ['rscript'],
    extensions: ['r', 'R'],
    load() {
      return import('@codemirror/legacy-modes/mode/r').then(m => legacy(m.r));
    },
  }),
  LanguageDescription.of({
    name: 'Ruby',
    alias: ['jruby', 'macruby', 'rake', 'rb', 'rbx'],
    extensions: ['rb'],
    filename: /^(Gemfile|Rakefile)$/,
    load() {
      return import('@codemirror/legacy-modes/mode/ruby').then(m =>
        legacy(m.ruby)
      );
    },
  }),
  LanguageDescription.of({
    name: 'Shell',
    alias: ['bash', 'sh', 'zsh'],
    extensions: ['sh', 'ksh', 'bash'],
    filename: /^PKGBUILD$/,
    load() {
      return import('@codemirror/legacy-modes/mode/shell').then(m =>
        legacy(m.shell)
      );
    },
  }),
  LanguageDescription.of({
    name: 'Swift',
    extensions: ['swift'],
    load() {
      return import('@codemirror/legacy-modes/mode/swift').then(m =>
        legacy(m.swift)
      );
    },
  }),
  LanguageDescription.of({
    name: 'VB.NET',
    extensions: ['vb'],
    load() {
      return import('@codemirror/legacy-modes/mode/vb').then(m => legacy(m.vb));
    },
  }),
];

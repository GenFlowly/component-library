import React from 'react';
import ReactMarkdown, { type Options } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  MarkdownImage,
  MarkdownLink,
} from '../../common/TextContainer/markdownElements';
import styles from './Thinking.module.scss';

// Tool, sub-agent and coding-agent text is untrusted like a reply: an image in
// it is never loaded and a link never navigates the app's own tab.
const COMPONENTS: Options['components'] = {
  img: MarkdownImage,
  a: MarkdownLink,
};

/** A step's text as the response reads: markdown in the reading face. */
export default function PanelMarkdown({
  text,
  className = '',
}: {
  text: string;
  className?: string;
}) {
  return (
    <div className={`${styles.markdown} ${className}`}>
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={COMPONENTS}>
        {text}
      </ReactMarkdown>
    </div>
  );
}

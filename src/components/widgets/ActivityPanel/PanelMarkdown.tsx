import React from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import styles from './Thinking.module.scss';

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
      <ReactMarkdown remarkPlugins={[remarkGfm]}>{text}</ReactMarkdown>
    </div>
  );
}

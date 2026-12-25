import React from 'react';

/**
 * Links in rendered markdown always open in a new tab — content links must
 * never navigate the app away. Styling (primary text color + underline)
 * comes from the .article rules in TextContainer.module.scss.
 */
export const MarkdownLink = ({ node, children, ...props }: any) => (
  <a {...props} target="_blank" rel="noopener noreferrer">
    {children}
  </a>
);

/** Where an image with no alt text is: its host and path, without the query. */
export const imageLinkText = (src: string): string => {
  try {
    const url = new URL(src);
    return url.host + url.pathname;
  } catch {
    return src;
  }
};

/**
 * An image in rendered markdown is never loaded: fetching it would tell its
 * host that the text was opened, and its address can carry what the model
 * read. It shows as a link instead.
 */
export const MarkdownImage = ({ node, src, alt }: any) =>
  src ? (
    <MarkdownLink href={src}>{alt || imageLinkText(src)}</MarkdownLink>
  ) : (
    <>{alt}</>
  );

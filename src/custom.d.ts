declare module '*.module.scss' {
  const classes: { [key: string]: string };
  export default classes;
}

declare module '*.module.css' {
  const classes: { [key: string]: string };
  export default classes;
}

declare module '*.svg' {
  const src: string;
  export default src;
}

// heic-to declares its CSP build only through package exports, which this
// project's module resolution doesn't read; its API is the default build's.
declare module 'heic-to/csp' {
  export * from 'heic-to';
}

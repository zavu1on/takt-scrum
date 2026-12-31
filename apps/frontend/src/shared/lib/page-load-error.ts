/** The code of a page could not be loaded. The error page explains it and offers a reload. */
export class PageLoadError extends Error {
  override name = 'PageLoadError';

  constructor(cause: unknown) {
    super('The code of the page could not be loaded', { cause });
  }
}

/** Who reads a stream, and of which project. */
export interface StreamViewer {
  /** The headers of the request that opened the stream. They name the session. */
  headers: Headers;
  organizationId: string;
  projectId: string;
  projectKey: string;
}

/** Tells whether the reader of an open stream may still read the project. */
export abstract class ViewerAccess {
  /**
   * Checks the session, the membership and the `view` permission again, without renewing the
   * session.
   */
  abstract canView(viewer: StreamViewer): Promise<boolean>;
}

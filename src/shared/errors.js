/**
 * An error that carries an HTTP status code.
 * The service throws these for business-rule violations (404, 409, 400) and
 * the HTTP layer turns them into `{ "error": message }` JSON responses.
 */
export class AppError extends Error {
  constructor(status, message) {
    super(message);
    this.name = "AppError";
    this.status = status;
  }
}

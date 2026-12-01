/** An error the shop expects and explains to the customer. */
export class ShopError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ShopError';
    this.status = status;
    this.code = code;
  }
}

export const notFound = (what: string): ShopError => new ShopError(404, 'not-found', `${what} was not found`);
export const invalid = (message: string): ShopError => new ShopError(400, 'invalid', message);
export const conflict = (message: string): ShopError => new ShopError(409, 'conflict', message);

export interface ApiResponseData<T = unknown> {
  success: boolean;
  statusCode: number;
  message: string;
  data: T | null;
  errors?: unknown[];
  meta?: PaginationMeta;
}

export interface PaginationMeta {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  hasNext: boolean;
  hasPrev: boolean;
}

export class ApiResponse<T = unknown> {
  public readonly success: boolean;
  public readonly statusCode: number;
  public readonly message: string;
  public readonly data: T | null;
  public readonly errors: unknown[];
  public readonly meta?: PaginationMeta;

  constructor(
    statusCode: number,
    message: string,
    data: T | null = null,
    errors: unknown[] = [],
    meta?: PaginationMeta
  ) {
    this.statusCode = statusCode;
    this.message = message;
    this.data = data;
    this.errors = errors;
    this.success = statusCode >= 200 && statusCode < 400;
    this.meta = meta;
  }

  static ok<T>(message: string, data: T, meta?: PaginationMeta) {
    return new ApiResponse<T>(200, message, data, [], meta);
  }

  static created<T>(message: string, data: T) {
    return new ApiResponse<T>(201, message, data);
  }

  static noContent(message = 'Success') {
    return new ApiResponse(204, message, null);
  }

  toJSON(): ApiResponseData<T> {
    const result: ApiResponseData<T> = {
      success: this.success,
      statusCode: this.statusCode,
      message: this.message,
      data: this.data,
    };
    if (this.errors.length > 0) result.errors = this.errors;
    if (this.meta) result.meta = this.meta;
    return result;
  }
}

export const buildPaginationMeta = (
  total: number,
  page: number,
  limit: number
): PaginationMeta => ({
  total,
  page,
  limit,
  totalPages: Math.ceil(total / limit),
  hasNext: page < Math.ceil(total / limit),
  hasPrev: page > 1,
});

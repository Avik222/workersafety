import { describe, expect, it } from "vitest";

import { ApiError, parseErrorResponse } from "./client";

describe("ApiError mapping", () => {
  it("maps contract error JSON into an ApiError instance", async () => {
    const response = new Response(
      JSON.stringify({
        error: {
          code: "validation_error",
          message: "Bad parameter",
          details: { field: "gas_ppm" },
        },
      }),
      { status: 422, headers: { "Content-Type": "application/json" } }
    );

    const err = await parseErrorResponse(response);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(422);
    expect(err.code).toBe("validation_error");
    expect(err.message).toBe("Bad parameter");
    expect(err.details).toEqual({ field: "gas_ppm" });
  });

  it("falls back to http_error when body is not contract JSON", async () => {
    const response = new Response("Internal Failure", {
      status: 500,
      statusText: "Internal Server Error",
    });

    const err = await parseErrorResponse(response);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(500);
    expect(err.code).toBe("http_error");
    expect(err.message).toBe("Internal Server Error");
  });
});

/** Navigate only when the server returned a usable page; HTTP errors fail closed. */
export async function gotoRequired(page, url, options = {}) {
  const response = await page.goto(url, options);
  if (!response || response.status() >= 400) {
    throw new Error(
      `Reference navigation failed with HTTP ${response?.status() ?? "no response"}: ${url}`,
    );
  }
  return response;
}

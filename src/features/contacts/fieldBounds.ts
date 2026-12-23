export const MAX_EMAIL_LEN = 320;
export const MAX_PHONE_LEN = 40;
export const MAX_DOMAIN_LEN = 255;
export const MAX_INDUSTRY_LEN = 100;
export const MAX_LINKEDIN_URL_LEN = 2048;
export const MAX_EMPLOYEE_COUNT = 2_147_483_647;
export const EMPLOYEE_COUNT_MESSAGE = `must be at most ${MAX_EMPLOYEE_COUNT}`;
export const ANNUAL_REVENUE_PATTERN = /^0*\d{1,12}(\.\d{1,2})?$/;
export const ANNUAL_REVENUE_MESSAGE =
  "must be a plain number up to 999999999999.99, with at most 2 decimals";

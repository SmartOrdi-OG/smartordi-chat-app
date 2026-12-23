import { sb } from './supabase';

// Mirrors extractFunctionErrorDetail() -- supabase-js wraps a non-2xx Edge
// Function response in a generic FunctionsHttpError; the actual reason
// (this project's own error codes, or Stripe's own rejection message) only
// lives in the raw HTTP response body via error.context.
async function extractFunctionErrorDetail(error) {
  if (!error) return '';
  try {
    if (error.context && typeof error.context.clone === 'function') {
      const body = await error.context.clone().json();
      if (typeof body?.detail === 'string') return body.detail;
      if (body?.detail?.message) return body.detail.message;
      if (body?.error) return body.error;
    }
  } catch { /* body wasn't JSON, or already consumed */ }
  return (error.message && error.message !== 'Edge Function returned a non-2xx status code') ? error.message : '';
}

// Real billing actions (supabase/functions/create-checkout-session,
// create-billing-portal-session) -- a plan change redirects to Stripe
// Checkout (brand-new subscriber) or the Billing Portal (already
// subscribed, changes the one existing subscription's price in place
// instead of creating a second one). Returns { url } or { error: string }.
export async function invokeBillingFunction(fnName, body) {
  try {
    const { data, error } = await sb.functions.invoke(fnName, { body });
    if (error || !data?.url) {
      const detail = await extractFunctionErrorDetail(error);
      return { error: detail || 'Weiterleitung zu Stripe fehlgeschlagen. Bitte später erneut versuchen.' };
    }
    return { url: data.url };
  } catch (e) {
    console.error(fnName + ' failed', e);
    const detail = await extractFunctionErrorDetail(e);
    return { error: detail || 'Weiterleitung zu Stripe fehlgeschlagen. Bitte später erneut versuchen.' };
  }
}

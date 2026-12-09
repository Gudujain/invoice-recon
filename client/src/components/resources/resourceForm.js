export const inputClass = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm'

export function requestError(error) {
  const data = error?.response?.data
  if (data?.errors?.length) {
    return data.errors.map(({ field, message }) => field ? `${field}: ${message}` : message).join(' ')
  }
  return data?.message || error?.message || 'Unable to reach the server. Please try again.'
}

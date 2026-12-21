const nairaFormatter = new Intl.NumberFormat('en-NG', {
  style: 'currency',
  currency: 'NGN',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

export function formatNaira(amount: number | string): string {
  const numericAmount = typeof amount === 'string' ? Number(amount) : amount
  if (!Number.isFinite(numericAmount)) {
    return '₦0.00'
  }
  return nairaFormatter.format(numericAmount)
}

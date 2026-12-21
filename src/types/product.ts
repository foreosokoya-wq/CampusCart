export interface Product {
  id: string
  name: string
  description: string | null
  category: string
  price_naira: number | string
  stock_quantity: number
}

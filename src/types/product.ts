export interface Product {
  id: string
  name: string
  description: string | null
  category: string
  price_naira: number | string
  stock_quantity: number
  is_active?: boolean
}

export interface CartItem {
  product: Product
  quantity: number
}


export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "audit_log": {
                  Row: {
                    "action": string,"actor_id": string | null,"created_at": string,"id": number,"new_data": Json | null,"old_data": Json | null,"record_id": string | null,"table_name": string,"tenant_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor_id"?: string | null,"created_at"?: string,"id"?: never,"new_data"?: Json | null,"old_data"?: Json | null,"record_id"?: string | null,"table_name": string,"tenant_id"?: string | null
                  }
                  Update: {
                    "action"?: string,"actor_id"?: string | null,"created_at"?: string,"id"?: never,"new_data"?: Json | null,"old_data"?: Json | null,"record_id"?: string | null,"table_name"?: string,"tenant_id"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"cash_movements": {
                  Row: {
                    "amount": number,"created_at": string,"created_by": string,"currency": string,"id": number,"kind": string,"reason": string,"shift_id": string,"tenant_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"created_at"?: string,"created_by": string,"currency": string,"id"?: never,"kind": string,"reason": string,"shift_id": string,"tenant_id": string
                  }
                  Update: {
                    "amount"?: number,"created_at"?: string,"created_by"?: string,"currency"?: string,"id"?: never,"kind"?: string,"reason"?: string,"shift_id"?: string,"tenant_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "cash_movements_shift_id_fkey"
      columns: ["shift_id"]
isOneToOne: false
      referencedRelation: "cash_shifts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "cash_movements_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"cash_registers": {
                  Row: {
                    "created_at": string,"id": string,"is_active": boolean,"name": string,"sort_order": number,"tenant_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"is_active"?: boolean,"name": string,"sort_order"?: number,"tenant_id": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"is_active"?: boolean,"name"?: string,"sort_order"?: number,"tenant_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "cash_registers_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"cash_shifts": {
                  Row: {
                    "closed_at": string | null,"closed_by": string | null,"counted_card_ves": number | null,"counted_cash_usd": number | null,"counted_cash_ves": number | null,"counted_mobile_ves": number | null,"counted_usdt": number | null,"expected_card_ves": number | null,"expected_cash_usd": number | null,"expected_cash_ves": number | null,"expected_mobile_ves": number | null,"expected_usdt": number | null,"id": string,"notes": string | null,"opened_at": string,"opened_by": string,"opening_usd": number,"opening_ves": number,"register_id": string,"sales_count": number | null,"status": string,"tenant_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "closed_at"?: string | null,"closed_by"?: string | null,"counted_card_ves"?: number | null,"counted_cash_usd"?: number | null,"counted_cash_ves"?: number | null,"counted_mobile_ves"?: number | null,"counted_usdt"?: number | null,"expected_card_ves"?: number | null,"expected_cash_usd"?: number | null,"expected_cash_ves"?: number | null,"expected_mobile_ves"?: number | null,"expected_usdt"?: number | null,"id"?: string,"notes"?: string | null,"opened_at"?: string,"opened_by": string,"opening_usd"?: number,"opening_ves"?: number,"register_id": string,"sales_count"?: number | null,"status"?: string,"tenant_id": string
                  }
                  Update: {
                    "closed_at"?: string | null,"closed_by"?: string | null,"counted_card_ves"?: number | null,"counted_cash_usd"?: number | null,"counted_cash_ves"?: number | null,"counted_mobile_ves"?: number | null,"counted_usdt"?: number | null,"expected_card_ves"?: number | null,"expected_cash_usd"?: number | null,"expected_cash_ves"?: number | null,"expected_mobile_ves"?: number | null,"expected_usdt"?: number | null,"id"?: string,"notes"?: string | null,"opened_at"?: string,"opened_by"?: string,"opening_usd"?: number,"opening_ves"?: number,"register_id"?: string,"sales_count"?: number | null,"status"?: string,"tenant_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "cash_shifts_register_id_fkey"
      columns: ["register_id"]
isOneToOne: false
      referencedRelation: "cash_registers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "cash_shifts_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"cash_adjustments": {
                  Row: { id: string; tenant_id: string; shift_id: string; source_method: string | null; source_amount: number | null; destination_method: string | null; destination_amount: number | null; reason: string; created_by: string; created_at: string }
                  Insert: never
                  Update: never
                  Relationships: []
                },"customers": {
                  Row: {
                    "identity_document": string | null,"address": string | null,"bottles_held": number,"created_at": string,"id": string,"last_order_at": string | null,"name": string,"notes": string | null,"orders_count": number,"phone": string,"reminded_at": string | null,"reminder_days": number | null,"tenant_id": string,"updated_at": string,"zone_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "identity_document"?: string | null,"address"?: string | null,"bottles_held"?: number,"created_at"?: string,"id"?: string,"last_order_at"?: string | null,"name": string,"notes"?: string | null,"orders_count"?: number,"phone": string,"reminded_at"?: string | null,"reminder_days"?: number | null,"tenant_id": string,"updated_at"?: string,"zone_id"?: string | null
                  }
                  Update: {
                    "identity_document"?: string | null,"address"?: string | null,"bottles_held"?: number,"created_at"?: string,"id"?: string,"last_order_at"?: string | null,"name"?: string,"notes"?: string | null,"orders_count"?: number,"phone"?: string,"reminded_at"?: string | null,"reminder_days"?: number | null,"tenant_id"?: string,"updated_at"?: string,"zone_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "customers_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "customers_zone_id_fkey"
      columns: ["zone_id"]
isOneToOne: false
      referencedRelation: "delivery_zones"
      referencedColumns: ["id"]
    }
                  ]
                },"delivery_slots": {
                  Row: {
                    "created_at": string,"id": string,"is_active": boolean,"name": string,"sort_order": number,"tenant_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"is_active"?: boolean,"name": string,"sort_order"?: number,"tenant_id": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"is_active"?: boolean,"name"?: string,"sort_order"?: number,"tenant_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "delivery_slots_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"delivery_zones": {
                  Row: {
                    "created_at": string,"id": string,"is_active": boolean,"name": string,"sort_order": number,"tenant_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"is_active"?: boolean,"name": string,"sort_order"?: number,"tenant_id": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"is_active"?: boolean,"name"?: string,"sort_order"?: number,"tenant_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "delivery_zones_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"exchange_rates": {
                  Row: {
                    "created_at": string,"created_by": string | null,"id": number,"rate_date": string,"rate_ves": number,"source": string,"tenant_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: never,"rate_date": string,"rate_ves": number,"source": string,"tenant_id": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: never,"rate_date"?: string,"rate_ves"?: number,"source"?: string,"tenant_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "exchange_rates_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"maintenance_logs": {
                  Row: {
                    "done_at": string,"done_by": string,"id": number,"notes": string | null,"task_id": string,"tenant_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "done_at"?: string,"done_by": string,"id"?: never,"notes"?: string | null,"task_id": string,"tenant_id": string
                  }
                  Update: {
                    "done_at"?: string,"done_by"?: string,"id"?: never,"notes"?: string | null,"task_id"?: string,"tenant_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "maintenance_logs_task_id_fkey"
      columns: ["task_id"]
isOneToOne: false
      referencedRelation: "maintenance_tasks"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "maintenance_logs_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"maintenance_tasks": {
                  Row: {
                    "created_at": string,"equipment": string,"every_days": number,"id": string,"is_active": boolean,"last_done_at": string | null,"sort_order": number,"task": string,"tenant_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"equipment": string,"every_days": number,"id"?: string,"is_active"?: boolean,"last_done_at"?: string | null,"sort_order"?: number,"task": string,"tenant_id": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"equipment"?: string,"every_days"?: number,"id"?: string,"is_active"?: boolean,"last_done_at"?: string | null,"sort_order"?: number,"task"?: string,"tenant_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "maintenance_tasks_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"message_templates": {
                  Row: {
                    "body": string,"key": string,"tenant_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "body": string,"key": string,"tenant_id": string,"updated_at"?: string
                  }
                  Update: {
                    "body"?: string,"key"?: string,"tenant_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "message_templates_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"modules": {
                  Row: {
                    "code": string,"description": string | null,"name": string,"sort_order": number,"tier": Database["public"]['Enums']["module_tier"]
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"description"?: string | null,"name": string,"sort_order"?: number,"tier": Database["public"]['Enums']["module_tier"]
                  }
                  Update: {
                    "code"?: string,"description"?: string | null,"name"?: string,"sort_order"?: number,"tier"?: Database["public"]['Enums']["module_tier"]
                  }
                  Relationships: [
                    
                  ]
                },"order_items": {
                  Row: {
                    "price_mode": string,"fulfillment": string,"id": number,"order_id": string,"product_id": string,"product_name": string,"qty": number,"tenant_id": string,"unit_price_usd": number
                  }
                  ComputedFields: never
                  Insert: {
                    "price_mode"?: string,"fulfillment"?: string,"id"?: never,"order_id": string,"product_id": string,"product_name": string,"qty": number,"tenant_id": string,"unit_price_usd": number
                  }
                  Update: {
                    "price_mode"?: string,"fulfillment"?: string,"id"?: never,"order_id"?: string,"product_id"?: string,"product_name"?: string,"qty"?: number,"tenant_id"?: string,"unit_price_usd"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "order_items_order_id_fkey"
      columns: ["order_id"]
isOneToOne: false
      referencedRelation: "orders"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "order_items_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "order_items_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"order_payment_reports": {
                  Row: {
                    "amount": number,"created_at": string,"currency": string,"id": number,"method": string,"order_id": string,"proof_path": string | null,"reference": string | null,"review_note": string | null,"reviewed_at": string | null,"reviewed_by": string | null,"status": string,"tenant_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"created_at"?: string,"currency": string,"id"?: never,"method": string,"order_id": string,"proof_path"?: string | null,"reference"?: string | null,"review_note"?: string | null,"reviewed_at"?: string | null,"reviewed_by"?: string | null,"status"?: string,"tenant_id": string
                  }
                  Update: {
                    "amount"?: number,"created_at"?: string,"currency"?: string,"id"?: never,"method"?: string,"order_id"?: string,"proof_path"?: string | null,"reference"?: string | null,"review_note"?: string | null,"reviewed_at"?: string | null,"reviewed_by"?: string | null,"status"?: string,"tenant_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "order_payment_reports_order_id_fkey"
      columns: ["order_id"]
isOneToOne: false
      referencedRelation: "orders"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "order_payment_reports_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"orders": {
                  Row: {
                    "address": string,"bottles_collected": number | null,"bottles_delivered": number | null,"cancel_reason": string | null,"cancelled_at": string | null,"channel": string,"confirmed_at": string | null,"contact_name": string,"created_at": string,"created_by": string | null,"customer_id": string,"delivered_at": string | null,"delivery_date": string,"dispatched_at": string | null,"driver_id": string | null,"id": string,"notes": string | null,"number": number,"payment_hint": string | null,"phone": string,"sale_id": string | null,"slot_id": string | null,"status": string,"tenant_id": string,"total_usd": number,"zone_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "address": string,"bottles_collected"?: number | null,"bottles_delivered"?: number | null,"cancel_reason"?: string | null,"cancelled_at"?: string | null,"channel": string,"confirmed_at"?: string | null,"contact_name": string,"created_at"?: string,"created_by"?: string | null,"customer_id": string,"delivered_at"?: string | null,"delivery_date": string,"dispatched_at"?: string | null,"driver_id"?: string | null,"id"?: string,"notes"?: string | null,"number": number,"payment_hint"?: string | null,"phone": string,"sale_id"?: string | null,"slot_id"?: string | null,"status"?: string,"tenant_id": string,"total_usd": number,"zone_id"?: string | null
                  }
                  Update: {
                    "address"?: string,"bottles_collected"?: number | null,"bottles_delivered"?: number | null,"cancel_reason"?: string | null,"cancelled_at"?: string | null,"channel"?: string,"confirmed_at"?: string | null,"contact_name"?: string,"created_at"?: string,"created_by"?: string | null,"customer_id"?: string,"delivered_at"?: string | null,"delivery_date"?: string,"dispatched_at"?: string | null,"driver_id"?: string | null,"id"?: string,"notes"?: string | null,"number"?: number,"payment_hint"?: string | null,"phone"?: string,"sale_id"?: string | null,"slot_id"?: string | null,"status"?: string,"tenant_id"?: string,"total_usd"?: number,"zone_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "orders_customer_id_fkey"
      columns: ["customer_id"]
isOneToOne: false
      referencedRelation: "customers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "orders_sale_id_fkey"
      columns: ["sale_id"]
isOneToOne: false
      referencedRelation: "sales"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "orders_slot_id_fkey"
      columns: ["slot_id"]
isOneToOne: false
      referencedRelation: "delivery_slots"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "orders_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "orders_zone_id_fkey"
      columns: ["zone_id"]
isOneToOne: false
      referencedRelation: "delivery_zones"
      referencedColumns: ["id"]
    }
                  ]
                },"platform_admins": {
                  Row: {
                    "created_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"product_recipes": {
                  Row: {
                    "apply_loss": boolean,"consumed_at": string,"liters_per_unit": number,"product_id": string,"tenant_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "apply_loss"?: boolean,"consumed_at"?: string,"liters_per_unit": number,"product_id": string,"tenant_id": string,"updated_at"?: string
                  }
                  Update: {
                    "apply_loss"?: boolean,"consumed_at"?: string,"liters_per_unit"?: number,"product_id"?: string,"tenant_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "product_recipes_tenant_id_product_id_fkey"
      columns: ["tenant_id","product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["tenant_id","id"]
    }
                  ]
                },"production_batches": {
                  Row: {
                    "created_at": string,"created_by": string,"id": string,"liters_used": number,"note": string | null,"product_id": string,"qty": number,"tenant_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by": string,"id"?: string,"liters_used": number,"note"?: string | null,"product_id": string,"qty": number,"tenant_id": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string,"id"?: string,"liters_used"?: number,"note"?: string | null,"product_id"?: string,"qty"?: number,"tenant_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "production_batches_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "production_batches_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"products": {
                  Row: {
                    "delivery_price_usd": number | null,"wholesale_price_usd": number | null,"created_at": string,"id": string,"is_active": boolean,"name": string,"price_usd": number,"shortcut": number | null,"sort_order": number,"stock_mode": string,"stock_qty": number,"tenant_id": string,"unit_label": string,"updated_at": string,"web_enabled": boolean
                  }
                  ComputedFields: never
                  Insert: {
                    "delivery_price_usd"?: number | null,"wholesale_price_usd"?: number | null,"created_at"?: string,"id"?: string,"is_active"?: boolean,"name": string,"price_usd": number,"shortcut"?: number | null,"sort_order"?: number,"stock_mode"?: string,"stock_qty"?: number,"tenant_id": string,"unit_label"?: string,"updated_at"?: string,"web_enabled"?: boolean
                  }
                  Update: {
                    "delivery_price_usd"?: number | null,"wholesale_price_usd"?: number | null,"created_at"?: string,"id"?: string,"is_active"?: boolean,"name"?: string,"price_usd"?: number,"shortcut"?: number | null,"sort_order"?: number,"stock_mode"?: string,"stock_qty"?: number,"tenant_id"?: string,"unit_label"?: string,"updated_at"?: string,"web_enabled"?: boolean
                  }
                  Relationships: [
                    {
      foreignKeyName: "products_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "created_at": string,"full_name": string,"id": string,"phone": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"full_name"?: string,"id": string,"phone"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"full_name"?: string,"id"?: string,"phone"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"quality_checks": {
                  Row: {
                    "chlorine_ppm": number | null,"created_at": string,"created_by": string,"id": number,"notes": string | null,"ph": number | null,"point": string,"tank_id": string | null,"tds_ppm": number | null,"tenant_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "chlorine_ppm"?: number | null,"created_at"?: string,"created_by"?: string,"id"?: never,"notes"?: string | null,"ph"?: number | null,"point": string,"tank_id"?: string | null,"tds_ppm"?: number | null,"tenant_id": string
                  }
                  Update: {
                    "chlorine_ppm"?: number | null,"created_at"?: string,"created_by"?: string,"id"?: never,"notes"?: string | null,"ph"?: number | null,"point"?: string,"tank_id"?: string | null,"tds_ppm"?: number | null,"tenant_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "quality_checks_tank_id_fkey"
      columns: ["tank_id"]
isOneToOne: false
      referencedRelation: "tanks"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "quality_checks_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"quality_check_voids": {
                  Row: {
                    "check_id": number,"created_at": string,"tenant_id": string,"voided_by": string
                  }
                  ComputedFields: never
                  Insert: {
                    "check_id": number,"created_at"?: string,"tenant_id": string,"voided_by"?: string
                  }
                  Update: {
                    "check_id"?: number,"created_at"?: string,"tenant_id"?: string,"voided_by"?: string
                  }
                  Relationships: []
                },"sale_items": {
                  Row: {
                    "fulfillment": string,"price_mode": string,"id": number,"line_total_usd": number,"liters": number,"product_id": string,"product_name": string,"qty": number,"sale_id": string,"tenant_id": string,"unit_price_usd": number
                  }
                  ComputedFields: never
                  Insert: {
                    "fulfillment"?: string,"price_mode"?: string,"id"?: never,"line_total_usd": number,"liters"?: number,"product_id": string,"product_name": string,"qty": number,"sale_id": string,"tenant_id": string,"unit_price_usd": number
                  }
                  Update: {
                    "fulfillment"?: string,"price_mode"?: string,"id"?: never,"line_total_usd"?: number,"liters"?: number,"product_id"?: string,"product_name"?: string,"qty"?: number,"sale_id"?: string,"tenant_id"?: string,"unit_price_usd"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "sale_items_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sale_items_sale_id_fkey"
      columns: ["sale_id"]
isOneToOne: false
      referencedRelation: "sales"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sale_items_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"sale_payments": {
                  Row: {
                    "amount": number,"amount_usd": number,"currency": string,"id": number,"method": string,"reference": string | null,"sale_id": string,"tenant_id": string,"verification": string,"verification_note": string | null,"verified_at": string | null,"verified_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"amount_usd": number,"currency": string,"id"?: never,"method": string,"reference"?: string | null,"sale_id": string,"tenant_id": string,"verification"?: string,"verification_note"?: string | null,"verified_at"?: string | null,"verified_by"?: string | null
                  }
                  Update: {
                    "amount"?: number,"amount_usd"?: number,"currency"?: string,"id"?: never,"method"?: string,"reference"?: string | null,"sale_id"?: string,"tenant_id"?: string,"verification"?: string,"verification_note"?: string | null,"verified_at"?: string | null,"verified_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "sale_payments_sale_id_fkey"
      columns: ["sale_id"]
isOneToOne: false
      referencedRelation: "sales"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sale_payments_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"sales": {
                  Row: {
                    "change_rounding_ves": number,"change_usd": number,"change_ves": number,"channel": string,"created_at": string,"customer_name": string | null,"customer_phone": string | null,"id": string,"number": number,"paid_usd": number,"rate_date": string,"rate_ves": number,"recorded_by": string,"seller_id": string,"shift_id": string | null,"status": string,"stock_warning": boolean,"tenant_id": string,"total_usd": number,"total_ves": number,"void_reason": string | null,"voided_at": string | null,"voided_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "change_rounding_ves"?: number,"change_usd"?: number,"change_ves"?: number,"channel"?: string,"created_at"?: string,"customer_name"?: string | null,"customer_phone"?: string | null,"id": string,"number": number,"paid_usd": number,"rate_date": string,"rate_ves": number,"recorded_by": string,"seller_id": string,"shift_id"?: string | null,"status"?: string,"stock_warning"?: boolean,"tenant_id": string,"total_usd": number,"total_ves": number,"void_reason"?: string | null,"voided_at"?: string | null,"voided_by"?: string | null
                  }
                  Update: {
                    "change_rounding_ves"?: number,"change_usd"?: number,"change_ves"?: number,"channel"?: string,"created_at"?: string,"customer_name"?: string | null,"customer_phone"?: string | null,"id"?: string,"number"?: number,"paid_usd"?: number,"rate_date"?: string,"rate_ves"?: number,"recorded_by"?: string,"seller_id"?: string,"shift_id"?: string | null,"status"?: string,"stock_warning"?: boolean,"tenant_id"?: string,"total_usd"?: number,"total_ves"?: number,"void_reason"?: string | null,"voided_at"?: string | null,"voided_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "sales_shift_id_fkey"
      columns: ["shift_id"]
isOneToOne: false
      referencedRelation: "cash_shifts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sales_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"stock_movements": {
                  Row: {
                    "batch_id": string | null,"created_at": string,"created_by": string | null,"id": number,"kind": string,"note": string | null,"product_id": string,"qty": number,"qty_after": number,"sale_id": string | null,"tenant_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "batch_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"id"?: never,"kind": string,"note"?: string | null,"product_id": string,"qty": number,"qty_after": number,"sale_id"?: string | null,"tenant_id": string
                  }
                  Update: {
                    "batch_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"id"?: never,"kind"?: string,"note"?: string | null,"product_id"?: string,"qty"?: number,"qty_after"?: number,"sale_id"?: string | null,"tenant_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "stock_movements_batch_id_fkey"
      columns: ["batch_id"]
isOneToOne: false
      referencedRelation: "production_batches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "stock_movements_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "stock_movements_sale_id_fkey"
      columns: ["sale_id"]
isOneToOne: false
      referencedRelation: "sales"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "stock_movements_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"tanks": {
                  Row: {
                    "capacity_l": number,"created_at": string,"id": string,"is_active": boolean,"level_l": number,"name": string,"sort_order": number,"tenant_id": string,"updated_at": string,"water_type": string
                  }
                  ComputedFields: never
                  Insert: {
                    "capacity_l": number,"created_at"?: string,"id"?: string,"is_active"?: boolean,"level_l"?: number,"name": string,"sort_order"?: number,"tenant_id": string,"updated_at"?: string,"water_type": string
                  }
                  Update: {
                    "capacity_l"?: number,"created_at"?: string,"id"?: string,"is_active"?: boolean,"level_l"?: number,"name"?: string,"sort_order"?: number,"tenant_id"?: string,"updated_at"?: string,"water_type"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "tanks_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"tenant_members": {
                  Row: {
                    "can_dispatch": boolean,"created_at": string,"is_active": boolean,"pin_hash": string | null,"role": Database["public"]['Enums']["app_role"],"tenant_id": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "can_dispatch"?: boolean,"created_at"?: string,"is_active"?: boolean,"pin_hash"?: string | null,"role": Database["public"]['Enums']["app_role"],"tenant_id": string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "can_dispatch"?: boolean,"created_at"?: string,"is_active"?: boolean,"pin_hash"?: string | null,"role"?: Database["public"]['Enums']["app_role"],"tenant_id"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "tenant_members_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"tenant_modules": {
                  Row: {
                    "enabled": boolean,"module_code": string,"tenant_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "enabled"?: boolean,"module_code": string,"tenant_id": string,"updated_at"?: string
                  }
                  Update: {
                    "enabled"?: boolean,"module_code"?: string,"tenant_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "tenant_modules_module_code_fkey"
      columns: ["module_code"]
isOneToOne: false
      referencedRelation: "modules"
      referencedColumns: ["code"]
    },{
      foreignKeyName: "tenant_modules_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"tenants": {
                  Row: {
                    "address": string | null,"created_at": string,"id": string,"is_active": boolean,"legal_name": string | null,"name": string,"phone": string | null,"settings": NonNullable<Json>,"slug": string,"tax_id": string | null,"timezone": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "address"?: string | null,"created_at"?: string,"id"?: string,"is_active"?: boolean,"legal_name"?: string | null,"name": string,"phone"?: string | null,"settings"?: NonNullable<Json>,"slug": string,"tax_id"?: string | null,"timezone"?: string,"updated_at"?: string
                  }
                  Update: {
                    "address"?: string | null,"created_at"?: string,"id"?: string,"is_active"?: boolean,"legal_name"?: string | null,"name"?: string,"phone"?: string | null,"settings"?: NonNullable<Json>,"slug"?: string,"tax_id"?: string | null,"timezone"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"water_movements": {
                  Row: {
                    "batch_id": string | null,"created_at": string,"created_by": string | null,"id": number,"kind": string,"level_after": number,"liters": number,"note": string | null,"sale_id": string | null,"tank_id": string,"tenant_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "batch_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"id"?: never,"kind": string,"level_after": number,"liters": number,"note"?: string | null,"sale_id"?: string | null,"tank_id": string,"tenant_id": string
                  }
                  Update: {
                    "batch_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"id"?: never,"kind"?: string,"level_after"?: number,"liters"?: number,"note"?: string | null,"sale_id"?: string | null,"tank_id"?: string,"tenant_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "water_movements_batch_id_fkey"
      columns: ["batch_id"]
isOneToOne: false
      referencedRelation: "production_batches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "water_movements_sale_id_fkey"
      columns: ["sale_id"]
isOneToOne: false
      referencedRelation: "sales"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "water_movements_tank_id_fkey"
      columns: ["tank_id"]
isOneToOne: false
      referencedRelation: "tanks"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "water_movements_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "add_cash_movement":
{ Args: { "p_amount": number,"p_currency": string,"p_kind": string,"p_pos_token"?: string,"p_reason": string,"p_shift_id": string }; Returns: undefined
                           },
"adjust_stock":
{ Args: { "p_product_id": string,"p_qty": number,"p_reason": string }; Returns: undefined
                           },
"adjust_tank_level":
{ Args: { "p_level_l": number,"p_reason": string,"p_tank_id": string }; Returns: undefined
                           },
"apply_product_template":
{ Args: { "p_template": string,"p_tenant_id": string }; Returns: number
                           },
"cancel_order":
{ Args: { "p_order_id": string,"p_reason": string }; Returns: undefined
                           },
"clear_manual_rate":
{ Args: { "p_tenant_id": string }; Returns: undefined
                           },
"close_shift":
{ Args: { "p_counted_card_ves": number,"p_counted_cash_usd": number,"p_counted_cash_ves": number,"p_counted_mobile_ves": number,"p_counted_usdt": number,"p_notes"?: string,"p_pos_token"?: string,"p_shift_id": string }; Returns: undefined
                           },
"complete_maintenance":
{ Args: { "p_notes"?: string,"p_task_id": string }; Returns: undefined
                           },
"control_db_health":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"create_customer_with_document":
{ Args: { p_address?: string; p_document: string | null; p_name: string; p_notes?: string; p_phone: string; p_tenant_id: string; p_zone_id?: string }; Returns: string },
"create_customer":
{ Args: { "p_address"?: string,"p_name": string,"p_notes"?: string,"p_phone": string,"p_tenant_id": string,"p_zone_id"?: string }; Returns: string
                           },
"create_demo_tenant":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"create_sale":
{ Args: { "p_change_usd"?: number,"p_change_ves"?: number,"p_customer_name"?: string,"p_customer_phone"?: string,"p_items": Json,"p_payments": Json,"p_pos_token"?: string,"p_register_id"?: string,"p_sale_id": string,"p_tenant_id": string }; Returns: Json
                           },
"create_staff_order_for_customer":
{ Args: { p_tenant_id: string; p_customer_id: string; p_name: string; p_address: string; p_zone_id: string | null; p_slot_id: string | null; p_delivery_date: string; p_items: Json; p_payment_hint?: string; p_notes?: string }; Returns: Json },
"create_staff_order":
{ Args: { "p_address": string,"p_delivery_date": string,"p_items": Json,"p_name": string,"p_notes"?: string,"p_payment_hint"?: string,"p_phone": string,"p_slot_id"?: string | null,"p_tenant_id": string,"p_zone_id"?: string | null }; Returns: Json
                           },
"create_tenant":
{ Args: { "p_name": string,"p_owner_user_id": string,"p_slug": string }; Returns: string
                           },
"deliver_order":
{ Args: { "p_bottles_collected": number,"p_bottles_delivered": number,"p_change_usd": number,"p_change_ves": number,"p_order_id": string,"p_payments": Json,"p_register_id": string }; Returns: Json
                           },
"delete_cancelled_order":
{ Args: { "p_order_id": string }; Returns: undefined
                           },
"delete_or_archive_customer":
{ Args: { "p_customer_id": string }; Returns: string
                           },
"delete_or_archive_maintenance_task":
{ Args: { "p_task_id": string }; Returns: string
                           },
"delete_or_archive_product":
{ Args: { "p_product_id": string }; Returns: string
                           },
"delete_or_archive_register":
{ Args: { "p_register_id": string }; Returns: string
                           },
"delete_or_archive_tank":
{ Args: { "p_tank_id": string }; Returns: string
                           },
"delete_quality_check":
{ Args: { "p_check_id": number }; Returns: undefined
                           },
"get_panel_home_sdui":
{ Args: { "p_tenant_id": string }; Returns: Json },
"get_pos_bootstrap":
{ Args: { "p_tenant_id": string }; Returns: Json },
"get_current_rate":
{ Args: { "p_tenant_id": string }; Returns: Json
                           },
"confirm_customer_portal_link":
{ Args: { p_customer_id: string; p_user_id: string }; Returns: undefined },
"find_order_customer_by_document":
{ Args: { p_tenant_id: string; p_document: string }; Returns: Json },
"get_customer_portal_links":
{ Args: { p_customer_id: string }; Returns: Json },
"get_customer_detail":
{ Args: { "p_customer_id": string }; Returns: Json
                           },
"get_due_reminders":
{ Args: { "p_tenant_id": string }; Returns: Json
                           },
"get_my_context":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"get_order_signature":
{ Args: { "p_order_id": string }; Returns: string
                           },
"get_public_note":
{ Args: { "p_sale_id": string,"p_signature": string }; Returns: Json
                           },
"get_public_order":
{ Args: { "p_order_id": string,"p_signature": string }; Returns: Json
                           },
"get_sale_note":
{ Args: { "p_sale_id": string }; Returns: Json
                           },
"get_sales_report":
{ Args: { "p_from": string,"p_tenant_id": string,"p_to": string }; Returns: Json
                           },
"get_portal_customer_profile":
{ Args: { p_slug: string }; Returns: Json },
"save_portal_customer_profile":
{ Args: { p_slug: string; p_name: string; p_phone: string; p_document: string; p_address: string; p_zone_id: string | null }; Returns: Json },
"get_web_catalog":
{ Args: { "p_slug": string }; Returns: Json
                           },
"ingest_bcv_rate":
{ Args: { "p_rate_date": string,"p_rate_ves": number }; Returns: number
                           },
"list_customers":
{ Args: { "p_tenant_id": string }; Returns: Json
                           },
"mark_reminded":
{ Args: { "p_customer_id": string }; Returns: undefined
                           },
"onboard_tenant":
{ Args: { "p_address"?: string,"p_legal_name"?: string,"p_name": string,"p_owner_user_id": string,"p_phone"?: string,"p_plan": string,"p_slug": string,"p_tax_id"?: string,"p_template"?: string }; Returns: string
                           },
"open_shift":
{ Args: { "p_opening_usd": number,"p_opening_ves": number,"p_pos_token"?: string,"p_register_id": string,"p_tenant_id": string }; Returns: string
                           },
"place_web_order":
{ Args: { "p_address": string,"p_delivery_date": string,"p_items": Json,"p_name": string,"p_notes"?: string,"p_payment_hint"?: string,"p_phone": string,"p_slot_id"?: string | null,"p_slug": string,"p_zone_id"?: string | null }; Returns: Json
                           },
"platform_delete_tenant":
{ Args: { "p_confirm_slug": string,"p_tenant_id": string }; Returns: Json
                           },
"platform_overview":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"platform_remove_member":
{ Args: { "p_tenant_id": string,"p_user_id": string }; Returns: undefined
                           },
"platform_reset_tenant":
{ Args: { "p_confirm_slug": string,"p_tenant_id": string }; Returns: Json
                           },
"platform_set_owner":
{ Args: { "p_tenant_id": string,"p_user_id": string }; Returns: undefined
                           },
"platform_tenant_members":
{ Args: { "p_tenant_id": string }; Returns: Json
                           },
"pos_current_shift":
{ Args: { "p_register_id": string,"p_tenant_id": string }; Returns: Json
                           },
"pos_lock":
{ Args: { "p_pos_token": string }; Returns: undefined
                           },
"pos_unlock":
{ Args: { "p_pin": string,"p_tenant_id": string }; Returns: Json
                           },
"record_cistern_fill":
{ Args: { "p_liters": number,"p_note"?: string,"p_tank_id": string }; Returns: undefined
                           },
"record_filtration":
{ Args: { "p_from_tank_id": string,"p_liters": number,"p_to_tank_id": string }; Returns: undefined
                           },
"record_production":
{ Args: { "p_note"?: string,"p_product_id": string,"p_qty": number }; Returns: Json
                           },
"remove_staff_member":
{ Args: { "p_tenant_id": string,"p_user_id": string }; Returns: undefined
                           },
"restore_default_templates":
{ Args: { "p_tenant_id": string }; Returns: undefined
                           },
"review_payment_report":
{ Args: { "p_accept": boolean,"p_note"?: string,"p_report_id": number }; Returns: undefined
                           },
"set_manual_rate":
{ Args: { "p_rate_ves": number,"p_tenant_id": string }; Returns: undefined
                           },
"record_cash_adjustment":
{ Args: { p_id: string; p_shift_id: string; p_source_method: string | null; p_source_amount: number | null; p_destination_method: string | null; p_destination_amount: number | null; p_reason: string }; Returns: string },
"save_customer_document":
{ Args: { "p_customer_id": string,"p_document": string }; Returns: undefined
                           },
"set_member_pin":
{ Args: { "p_pin": string,"p_tenant_id": string,"p_user_id": string }; Returns: undefined
                           },
"set_tenant_active":
{ Args: { "p_active": boolean,"p_tenant_id": string }; Returns: undefined
                           },
"set_tenant_module":
{ Args: { "p_enabled": boolean,"p_module_code": string,"p_tenant_id": string }; Returns: undefined
                           },
"submit_payment_report":
{ Args: { "p_amount": number,"p_method": string,"p_order_id": string,"p_proof_path": string,"p_reference": string,"p_signature": string }; Returns: number
                           },
"update_customer":
{ Args: { "p_address"?: string | null,"p_bottles_held"?: number | null,"p_customer_id": string,"p_is_active"?: boolean,"p_name": string,"p_notes"?: string | null,"p_phone": string,"p_reminder_days"?: number | null,"p_zone_id"?: string | null }; Returns: undefined
                           },
"update_order":
{ Args: { "p_delivery_date"?: string,"p_driver_id"?: string,"p_order_id": string,"p_slot_id"?: string,"p_status": string }; Returns: undefined
                           },
"update_staff_member":
{ Args: { "p_can_dispatch": boolean,"p_full_name": string,"p_is_active": boolean,"p_role": Database["public"]['Enums']["app_role"],"p_tenant_id": string,"p_user_id": string }; Returns: undefined
                           },
"upsert_tenant_member":
{ Args: { "p_can_dispatch"?: boolean,"p_is_active"?: boolean,"p_role": Database["public"]['Enums']["app_role"],"p_tenant_id": string,"p_user_id": string }; Returns: undefined
                           },
"verify_payment":
{ Args: { "p_approve": boolean,"p_note"?: string,"p_payment_id": number }; Returns: undefined
                           },
"void_sale":
{ Args: { "p_reason": string,"p_sale_id": string }; Returns: undefined
                           }
          }
          Enums: {
            "app_role": "owner"|"admin"|"seller"|"station","module_tier": "base"|"pro"|"addon"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            "app_role": ["owner", "admin", "seller", "station"],"module_tier": ["base", "pro", "addon"]
          }
        }
} as const

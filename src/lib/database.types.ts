export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  public: {
    Tables: {
      customers: {
        Row: {
          id: string
          name: string
          phone: string | null
          whatsapp: string | null
          wholesale: boolean
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          name: string
          phone?: string | null
          whatsapp?: string | null
          wholesale?: boolean
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          name?: string
          phone?: string | null
          whatsapp?: string | null
          wholesale?: boolean
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      inventory: {
        Row: {
          id: string
          material: string
          color: string | null
          brand: string | null
          quantity_grams: number | null
          remaining_grams: number | null
          unit_price: number | null
          active: boolean
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          material: string
          color?: string | null
          brand?: string | null
          quantity_grams?: number | null
          remaining_grams?: number | null
          unit_price?: number | null
          active?: boolean
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          material?: string
          color?: string | null
          brand?: string | null
          quantity_grams?: number | null
          remaining_grams?: number | null
          unit_price?: number | null
          active?: boolean
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      idea_collections: {
        Row: {
          id: string
          name: string
          target_date: string | null
          position: number
          created_at: string
        }
        Insert: {
          id?: string
          name: string
          target_date?: string | null
          position?: number
          created_at?: string
        }
        Update: {
          id?: string
          name?: string
          target_date?: string | null
          position?: number
          created_at?: string
        }
        Relationships: []
      }
      ideas: {
        Row: {
          id: string
          title: string
          url: string | null
          source: string
          preview_image_url: string | null
          preview_author: string | null
          collection_id: string | null
          status: string
          priority: string
          notes: string | null
          created_by: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          title: string
          url?: string | null
          source?: string
          preview_image_url?: string | null
          preview_author?: string | null
          collection_id?: string | null
          status?: string
          priority?: string
          notes?: string | null
          created_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          title?: string
          url?: string | null
          source?: string
          preview_image_url?: string | null
          preview_author?: string | null
          collection_id?: string | null
          status?: string
          priority?: string
          notes?: string | null
          created_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'ideas_collection_id_fkey'
            columns: ['collection_id']
            isOneToOne: false
            referencedRelation: 'idea_collections'
            referencedColumns: ['id']
          },
        ]
      }
      filament_lines: {
        Row: {
          id: string
          brand: string
          name: string
          material: string
          presentation: string
          price: number | null
          refill_price: number | null
          accent: string | null
          position: number
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          brand: string
          name: string
          material?: string
          presentation?: string
          price?: number | null
          refill_price?: number | null
          accent?: string | null
          position?: number
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          brand?: string
          name?: string
          material?: string
          presentation?: string
          price?: number | null
          refill_price?: number | null
          accent?: string | null
          position?: number
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      filament_colors: {
        Row: {
          id: string
          line_id: string
          name: string
          swatch: string
          finish: string
          price: number | null
          stock: number
          stock_refill: number | null
          spool_available: boolean
          min_stock: number
          position: number
          created_at: string
          updated_at: string
          open_grams: number
          open_checked_at: string | null
        }
        Insert: {
          id?: string
          line_id: string
          name: string
          swatch?: string
          finish?: string
          price?: number | null
          stock?: number
          stock_refill?: number | null
          spool_available?: boolean
          min_stock?: number
          position?: number
          created_at?: string
          updated_at?: string
          open_grams?: number
          open_checked_at?: string | null
        }
        Update: {
          id?: string
          line_id?: string
          name?: string
          swatch?: string
          finish?: string
          price?: number | null
          stock?: number
          stock_refill?: number | null
          spool_available?: boolean
          min_stock?: number
          position?: number
          created_at?: string
          updated_at?: string
          open_grams?: number
          open_checked_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'filament_colors_line_id_fkey'
            columns: ['line_id']
            isOneToOne: false
            referencedRelation: 'filament_lines'
            referencedColumns: ['id']
          },
        ]
      }
      filament_log: {
        Row: {
          id: string
          created_at: string
          operator_id: string | null
          kind: string
          line_label: string
          color_label: string | null
          refill: boolean
          delta: number | null
          note: string | null
        }
        Insert: {
          id?: string
          created_at?: string
          operator_id?: string | null
          kind: string
          line_label: string
          color_label?: string | null
          refill?: boolean
          delta?: number | null
          note?: string | null
        }
        Update: {
          id?: string
          created_at?: string
          operator_id?: string | null
          kind?: string
          line_label?: string
          color_label?: string | null
          refill?: boolean
          delta?: number | null
          note?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'filament_log_operator_id_fkey'
            columns: ['operator_id']
            isOneToOne: false
            referencedRelation: 'operators'
            referencedColumns: ['id']
          },
        ]
      }
      filament_movements: {
        Row: {
          id: string
          color_id: string
          refill: boolean
          delta: number
          kind: string
          note: string | null
          operator_id: string | null
          created_at: string
        }
        Insert: {
          id?: string
          color_id: string
          refill?: boolean
          delta: number
          kind: string
          note?: string | null
          operator_id?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          color_id?: string
          refill?: boolean
          delta?: number
          kind?: string
          note?: string | null
          operator_id?: string | null
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'filament_movements_color_id_fkey'
            columns: ['color_id']
            isOneToOne: false
            referencedRelation: 'filament_colors'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'filament_movements_operator_id_fkey'
            columns: ['operator_id']
            isOneToOne: false
            referencedRelation: 'operators'
            referencedColumns: ['id']
          },
        ]
      }
      filament_sales: {
        Row: {
          color_id: string | null
          color_label: string
          created_at: string
          customer: string | null
          id: string
          line_label: string
          operator_id: string | null
          payment: string
          quantity: number
          refill: boolean
          total: number | null
          unit_price: number
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }
        Insert: {
          color_id?: string | null
          color_label: string
          created_at?: string
          customer?: string | null
          id?: string
          line_label: string
          operator_id?: string | null
          payment: string
          quantity: number
          refill?: boolean
          total?: number | null
          unit_price: number
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Update: {
          color_id?: string | null
          color_label?: string
          created_at?: string
          customer?: string | null
          id?: string
          line_label?: string
          operator_id?: string | null
          payment?: string
          quantity?: number
          refill?: boolean
          total?: number | null
          unit_price?: number
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'filament_sales_color_id_fkey'
            columns: ['color_id']
            isOneToOne: false
            referencedRelation: 'filament_colors'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'filament_sales_operator_id_fkey'
            columns: ['operator_id']
            isOneToOne: false
            referencedRelation: 'operators'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'filament_sales_voided_by_fkey'
            columns: ['voided_by']
            isOneToOne: false
            referencedRelation: 'operators'
            referencedColumns: ['id']
          },
        ]
      }
      stock_counts: {
        Row: {
          created_at: string
          id: string
          operator_id: string | null
          resolved_at: string | null
          resolved_by: string | null
          status: string
        }
        Insert: {
          created_at?: string
          id?: string
          operator_id?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          status?: string
        }
        Update: {
          created_at?: string
          id?: string
          operator_id?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: 'stock_counts_operator_id_fkey'
            columns: ['operator_id']
            isOneToOne: false
            referencedRelation: 'operators'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'stock_counts_resolved_by_fkey'
            columns: ['resolved_by']
            isOneToOne: false
            referencedRelation: 'operators'
            referencedColumns: ['id']
          },
        ]
      }
      stock_count_items: {
        Row: {
          color_id: string | null
          color_label: string
          count_id: string
          counted: number
          expected: number
          id: string
          line_label: string
          refill: boolean
        }
        Insert: {
          color_id?: string | null
          color_label: string
          count_id: string
          counted: number
          expected: number
          id?: string
          line_label: string
          refill?: boolean
        }
        Update: {
          color_id?: string | null
          color_label?: string
          count_id?: string
          counted?: number
          expected?: number
          id?: string
          line_label?: string
          refill?: boolean
        }
        Relationships: [
          {
            foreignKeyName: 'stock_count_items_count_id_fkey'
            columns: ['count_id']
            isOneToOne: false
            referencedRelation: 'stock_counts'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'stock_count_items_color_id_fkey'
            columns: ['color_id']
            isOneToOne: false
            referencedRelation: 'filament_colors'
            referencedColumns: ['id']
          },
        ]
      }
      idea_files: {
        Row: {
          id: string
          idea_id: string
          storage_path: string
          kind: string
          file_name: string
          size_bytes: number | null
          position: number
          created_at: string
        }
        Insert: {
          id?: string
          idea_id: string
          storage_path: string
          kind: string
          file_name: string
          size_bytes?: number | null
          position?: number
          created_at?: string
        }
        Update: {
          id?: string
          idea_id?: string
          storage_path?: string
          kind?: string
          file_name?: string
          size_bytes?: number | null
          position?: number
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'idea_files_idea_id_fkey'
            columns: ['idea_id']
            isOneToOne: false
            referencedRelation: 'ideas'
            referencedColumns: ['id']
          },
        ]
      }
      notices: {
        Row: {
          id: string
          kind: string
          body: string
          important: boolean
          created_by: string | null
          created_at: string
          done_at: string | null
          done_by: string | null
          archived_at: string | null
          archived_by: string | null
          sector: string
          priority: string
          assignee_id: string | null
          due_on: string | null
          repeat: string | null
          link: string | null
          color: string
          pinned: boolean
          expires_on: string | null
          last_done_at: string | null
          last_done_by: string | null
        }
        Insert: {
          id?: string
          kind?: string
          body: string
          important?: boolean
          created_by?: string | null
          created_at?: string
          done_at?: string | null
          done_by?: string | null
          archived_at?: string | null
          archived_by?: string | null
          sector?: string
          priority?: string
          assignee_id?: string | null
          due_on?: string | null
          repeat?: string | null
          link?: string | null
          color?: string
          pinned?: boolean
          expires_on?: string | null
          last_done_at?: string | null
          last_done_by?: string | null
        }
        Update: {
          id?: string
          kind?: string
          body?: string
          important?: boolean
          created_by?: string | null
          created_at?: string
          done_at?: string | null
          done_by?: string | null
          archived_at?: string | null
          archived_by?: string | null
          sector?: string
          priority?: string
          assignee_id?: string | null
          due_on?: string | null
          repeat?: string | null
          link?: string | null
          color?: string
          pinned?: boolean
          expires_on?: string | null
          last_done_at?: string | null
          last_done_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'notices_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'operators'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'notices_done_by_fkey'
            columns: ['done_by']
            isOneToOne: false
            referencedRelation: 'operators'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'notices_archived_by_fkey'
            columns: ['archived_by']
            isOneToOne: false
            referencedRelation: 'operators'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'notices_assignee_id_fkey'
            columns: ['assignee_id']
            isOneToOne: false
            referencedRelation: 'operators'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'notices_last_done_by_fkey'
            columns: ['last_done_by']
            isOneToOne: false
            referencedRelation: 'operators'
            referencedColumns: ['id']
          },
        ]
      }
      notice_images: {
        Row: {
          id: string
          notice_id: string
          storage_path: string
          note: string | null
          position: number
          created_at: string
        }
        Insert: {
          id?: string
          notice_id: string
          storage_path: string
          note?: string | null
          position?: number
          created_at?: string
        }
        Update: {
          id?: string
          notice_id?: string
          storage_path?: string
          note?: string | null
          position?: number
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'notice_images_notice_id_fkey'
            columns: ['notice_id']
            isOneToOne: false
            referencedRelation: 'notices'
            referencedColumns: ['id']
          },
        ]
      }
      order_images: {
        Row: {
          id: string
          order_id: string
          storage_path: string
          note: string | null
          position: number
          created_at: string
        }
        Insert: {
          id?: string
          order_id: string
          storage_path: string
          note?: string | null
          position?: number
          created_at?: string
        }
        Update: {
          id?: string
          order_id?: string
          storage_path?: string
          note?: string | null
          position?: number
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'order_images_order_id_fkey'
            columns: ['order_id']
            isOneToOne: false
            referencedRelation: 'orders'
            referencedColumns: ['id']
          },
        ]
      }
      order_items: {
        Row: {
          id: string
          order_id: string
          product_type: string
          description: string
          personalization: string | null
          color_spec: Json
          quantity: number
          unit_price: number | null
          line_total: number | null
          position: number
          product_id: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          order_id: string
          product_type: string
          product_id?: string | null
          description: string
          personalization?: string | null
          color_spec?: Json
          quantity?: number
          unit_price?: number | null
          line_total?: number | null
          position?: number
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          order_id?: string
          product_type?: string
          product_id?: string | null
          description?: string
          personalization?: string | null
          color_spec?: Json
          quantity?: number
          unit_price?: number | null
          line_total?: number | null
          position?: number
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'order_items_order_id_fkey'
            columns: ['order_id']
            isOneToOne: false
            referencedRelation: 'orders'
            referencedColumns: ['id']
          },
        ]
      }
      order_production_tasks: {
        Row: {
          id: string
          order_id: string
          order_item_id: string | null
          label: string
          location: string | null
          color: string | null
          quantity_total: number
          quantity_done: number
          status: string
          updated_by: string | null
          position: number
          created_at: string
          updated_at: string
          filament_color_id: string | null
          grams: number | null
        }
        Insert: {
          id?: string
          order_id: string
          order_item_id?: string | null
          label: string
          location?: string | null
          color?: string | null
          quantity_total?: number
          quantity_done?: number
          status?: string
          updated_by?: string | null
          position?: number
          created_at?: string
          updated_at?: string
          filament_color_id?: string | null
          grams?: number | null
        }
        Update: {
          id?: string
          order_id?: string
          order_item_id?: string | null
          label?: string
          location?: string | null
          color?: string | null
          quantity_total?: number
          quantity_done?: number
          status?: string
          updated_by?: string | null
          position?: number
          created_at?: string
          updated_at?: string
          filament_color_id?: string | null
          grams?: number | null
        }
        Relationships: [
          {
            foreignKeyName: 'order_production_tasks_order_id_fkey'
            columns: ['order_id']
            isOneToOne: false
            referencedRelation: 'orders'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'order_production_tasks_order_item_id_fkey'
            columns: ['order_item_id']
            isOneToOne: false
            referencedRelation: 'order_items'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'order_production_tasks_updated_by_fkey'
            columns: ['updated_by']
            isOneToOne: false
            referencedRelation: 'operators'
            referencedColumns: ['id']
          },
        ]
      }
      operators: {
        Row: {
          id: string
          name: string
          initials: string
          color: string
          role: string
          active: boolean
          can_manage_products: boolean
          created_at: string
        }
        Insert: {
          id?: string
          name: string
          initials: string
          color?: string
          role?: string
          active?: boolean
          can_manage_products?: boolean
          created_at?: string
        }
        Update: {
          name?: string
          initials?: string
          color?: string
          role?: string
          active?: boolean
          can_manage_products?: boolean
        }
        Relationships: []
      }
      production_events: {
        Row: {
          id: string
          order_id: string
          task_id: string | null
          operator_id: string | null
          kind: string
          label: string
          from_status: string | null
          to_status: string | null
          delta: number | null
          created_at: string
        }
        Insert: {
          order_id: string
          kind: string
          label: string
          task_id?: string | null
          operator_id?: string | null
          from_status?: string | null
          to_status?: string | null
          delta?: number | null
        }
        Update: Record<string, never>
        Relationships: [
          {
            foreignKeyName: 'production_events_order_id_fkey'
            columns: ['order_id']
            isOneToOne: false
            referencedRelation: 'orders'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'production_events_operator_id_fkey'
            columns: ['operator_id']
            isOneToOne: false
            referencedRelation: 'operators'
            referencedColumns: ['id']
          },
        ]
      }
      order_plates: {
        Row: {
          id: string
          order_id: string
          file_name: string
          plate_index: number
          position: number
          copies: number
          done_copies: number
          print_seconds: number
          grams: number
          printer_model: string | null
          filaments: Json
          thumbnail_path: string | null
          created_by: string | null
          created_at: string
        }
        Insert: {
          id?: string
          order_id: string
          file_name: string
          plate_index?: number
          position?: number
          copies?: number
          done_copies?: number
          print_seconds: number
          grams?: number
          printer_model?: string | null
          filaments?: Json
          thumbnail_path?: string | null
          created_by?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          order_id?: string
          file_name?: string
          plate_index?: number
          position?: number
          copies?: number
          done_copies?: number
          print_seconds?: number
          grams?: number
          printer_model?: string | null
          filaments?: Json
          thumbnail_path?: string | null
          created_by?: string | null
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'order_plates_order_id_fkey'
            columns: ['order_id']
            isOneToOne: false
            referencedRelation: 'orders'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'order_plates_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'operators'
            referencedColumns: ['id']
          },
        ]
      }
      orders: {
        Row: {
          id: string
          customer_id: string
          product_type: string
          color_spec: Json
          personalization: string | null
          measurements: string | null
          observations: string | null
          order_date: string
          due_date: string
          total_amount: number | null
          deposit: number | null
          pending_balance: number | null
          payment_method: string | null
          status: Database['public']['Enums']['order_status']
          created_at: string
          updated_at: string
          origin_channel: string | null
          reference_link: string | null
          title: string | null
          description: string | null
          waiting_reason: string | null
          follow_up_on: string | null
          flexible: boolean
          urgent: boolean
          pp_sand: boolean
          pp_paint: boolean
          pp_notes: string | null
          sand_done: boolean
          paint_done: boolean
          stage_manual: boolean
          print_size: string | null
          print_hours: number | null
          machine_group: string
          plates_complete: boolean
        }
        Insert: {
          id?: string
          customer_id: string
          waiting_reason?: string | null
          follow_up_on?: string | null
          flexible?: boolean
          urgent?: boolean
          pp_sand?: boolean
          pp_paint?: boolean
          pp_notes?: string | null
          sand_done?: boolean
          paint_done?: boolean
          stage_manual?: boolean
          print_size?: string | null
          print_hours?: number | null
          machine_group?: string
          plates_complete?: boolean
          product_type?: string
          title?: string | null
          description?: string | null
          color_spec?: Json
          personalization?: string | null
          measurements?: string | null
          observations?: string | null
          order_date?: string
          due_date: string
          total_amount?: number | null
          deposit?: number | null
          pending_balance?: number | null
          payment_method?: string | null
          status?: Database['public']['Enums']['order_status']
          created_at?: string
          updated_at?: string
          origin_channel?: string | null
          reference_link?: string | null
        }
        Update: {
          id?: string
          customer_id?: string
          waiting_reason?: string | null
          follow_up_on?: string | null
          flexible?: boolean
          urgent?: boolean
          pp_sand?: boolean
          pp_paint?: boolean
          pp_notes?: string | null
          sand_done?: boolean
          paint_done?: boolean
          stage_manual?: boolean
          print_size?: string | null
          print_hours?: number | null
          machine_group?: string
          plates_complete?: boolean
          product_type?: string
          title?: string | null
          description?: string | null
          color_spec?: Json
          personalization?: string | null
          measurements?: string | null
          observations?: string | null
          order_date?: string
          due_date?: string
          total_amount?: number | null
          deposit?: number | null
          pending_balance?: number | null
          payment_method?: string | null
          status?: Database['public']['Enums']['order_status']
          created_at?: string
          updated_at?: string
          origin_channel?: string | null
          reference_link?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'orders_customer_id_fkey'
            columns: ['customer_id']
            isOneToOne: false
            referencedRelation: 'customers'
            referencedColumns: ['id']
          },
        ]
      }
      product_images: {
        Row: {
          id: string
          product_id: string
          path: string
          url: string
          position: number
          alt: string | null
          created_at: string
        }
        Insert: {
          id?: string
          product_id: string
          path: string
          url: string
          position?: number
          alt?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          product_id?: string
          path?: string
          url?: string
          position?: number
          alt?: string | null
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'product_images_product_id_fkey'
            columns: ['product_id']
            isOneToOne: false
            referencedRelation: 'products'
            referencedColumns: ['id']
          },
        ]
      }
      calc_profiles: {
        Row: {
          id: string
          name: string
          currency: string
          filament_price: number
          kwh_price: number
          printer_model: string | null
          printer_watts: number
          machine_life_hours: number
          spare_parts_cost: number
          error_margin_pct: number
          ml_surcharge: number
          updated_by: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          name: string
          currency?: string
          filament_price?: number
          kwh_price?: number
          printer_model?: string | null
          printer_watts?: number
          machine_life_hours?: number
          spare_parts_cost?: number
          error_margin_pct?: number
          ml_surcharge?: number
          updated_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          name?: string
          currency?: string
          filament_price?: number
          kwh_price?: number
          printer_model?: string | null
          printer_watts?: number
          machine_life_hours?: number
          spare_parts_cost?: number
          error_margin_pct?: number
          ml_surcharge?: number
          updated_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      piece_weights: {
        Row: {
          item_key: string
          label_key: string
          grams: number
          updated_by: string | null
          updated_at: string
        }
        Insert: {
          item_key: string
          label_key: string
          grams: number
          updated_by?: string | null
          updated_at?: string
        }
        Update: {
          item_key?: string
          label_key?: string
          grams?: number
          updated_by?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      product_parts: {
        Row: {
          id: string
          product_id: string
          label: string
          color: string | null
          quantity: number
          position: number
          created_at: string
        }
        Insert: {
          id?: string
          product_id: string
          label: string
          color?: string | null
          quantity?: number
          position?: number
          created_at?: string
        }
        Update: {
          id?: string
          product_id?: string
          label?: string
          color?: string | null
          quantity?: number
          position?: number
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'product_parts_product_id_fkey'
            columns: ['product_id']
            isOneToOne: false
            referencedRelation: 'products'
            referencedColumns: ['id']
          },
        ]
      }
      resources: {
        Row: {
          id: string
          name: string
          url: string
          category: string
          description: string | null
          price: string
          needs_account: boolean
          account_hint: string | null
          search_url: string | null
          pinned: boolean
          position: number
          created_by: string | null
          created_at: string
        }
        Insert: {
          id?: string
          name: string
          url: string
          category: string
          description?: string | null
          price?: string
          needs_account?: boolean
          account_hint?: string | null
          search_url?: string | null
          pinned?: boolean
          position?: number
          created_by?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          name?: string
          url?: string
          category?: string
          description?: string | null
          price?: string
          needs_account?: boolean
          account_hint?: string | null
          search_url?: string | null
          pinned?: boolean
          position?: number
          created_by?: string | null
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'resources_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'operators'
            referencedColumns: ['id']
          },
        ]
      }
      designs: {
        Row: {
          id: string
          kind: string
          name: string
          params: Json
          order_id: string | null
          files: Json
          thumbnail_path: string | null
          created_by: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          kind: string
          name: string
          params?: Json
          order_id?: string | null
          files?: Json
          thumbnail_path?: string | null
          created_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          kind?: string
          name?: string
          params?: Json
          order_id?: string | null
          files?: Json
          thumbnail_path?: string | null
          created_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'designs_order_id_fkey'
            columns: ['order_id']
            isOneToOne: false
            referencedRelation: 'orders'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'designs_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'operators'
            referencedColumns: ['id']
          },
        ]
      }
      product_log: {
        Row: {
          id: string
          created_at: string
          operator_id: string | null
          kind: string
          product_id: string | null
          product_label: string
          delta: number | null
          stock_after: number | null
          note: string | null
        }
        Insert: {
          id?: string
          created_at?: string
          operator_id?: string | null
          kind: string
          product_id?: string | null
          product_label: string
          delta?: number | null
          stock_after?: number | null
          note?: string | null
        }
        Update: {
          note?: string | null
        }
        Relationships: []
      }
      products: {
        Row: {
          id: string
          name: string
          description: string | null
          base_price: number | null
          stock_quantity: number
          image_url: string | null
          active: boolean
          ship_box: string | null
          created_at: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: string
          name: string
          description?: string | null
          base_price?: number | null
          stock_quantity?: number
          image_url?: string | null
          active?: boolean
          ship_box?: string | null
          created_at?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          name?: string
          description?: string | null
          base_price?: number | null
          stock_quantity?: number
          image_url?: string | null
          active?: boolean
          ship_box?: string | null
          created_at?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      cash_movements: {
        Row: {
          id: string
          at: string
          kind: 'expense' | 'withdrawal' | 'refund' | 'transfer'
          method: string
          to_method: string | null
          amount: number
          reason: string
          order_id: string | null
          sale_id: string | null
          operator_id: string | null
          voided_at: string | null
          voided_by: string | null
          void_reason: string | null
          created_at: string
        }
        Insert: {
          id?: string
          at?: string
          kind: 'expense' | 'withdrawal' | 'refund' | 'transfer'
          method?: string
          to_method?: string | null
          amount: number
          reason: string
          order_id?: string | null
          sale_id?: string | null
          operator_id?: string | null
          voided_at?: string | null
          voided_by?: string | null
          void_reason?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          at?: string
          kind?: 'expense' | 'withdrawal' | 'refund' | 'transfer'
          method?: string
          to_method?: string | null
          amount?: number
          reason?: string
          order_id?: string | null
          sale_id?: string | null
          operator_id?: string | null
          voided_at?: string | null
          voided_by?: string | null
          void_reason?: string | null
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'cash_movements_order_id_fkey'
            columns: ['order_id']
            isOneToOne: false
            referencedRelation: 'orders'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'cash_movements_sale_id_fkey'
            columns: ['sale_id']
            isOneToOne: false
            referencedRelation: 'sales'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'cash_movements_operator_id_fkey'
            columns: ['operator_id']
            isOneToOne: false
            referencedRelation: 'operators'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'cash_movements_voided_by_fkey'
            columns: ['voided_by']
            isOneToOne: false
            referencedRelation: 'operators'
            referencedColumns: ['id']
          },
        ]
      }
      cash_counts: {
        Row: {
          id: string
          at: string
          method: string
          counted: number
          expected: number
          difference: number | null
          note: string | null
          operator_id: string | null
          voided_at: string | null
          voided_by: string | null
          void_reason: string | null
          created_at: string
        }
        Insert: {
          id?: string
          at?: string
          method?: string
          counted: number
          expected: number
          note?: string | null
          operator_id?: string | null
          voided_at?: string | null
          voided_by?: string | null
          void_reason?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          at?: string
          method?: string
          counted?: number
          expected?: number
          note?: string | null
          operator_id?: string | null
          voided_at?: string | null
          voided_by?: string | null
          void_reason?: string | null
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'cash_counts_operator_id_fkey'
            columns: ['operator_id']
            isOneToOne: false
            referencedRelation: 'operators'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'cash_counts_voided_by_fkey'
            columns: ['voided_by']
            isOneToOne: false
            referencedRelation: 'operators'
            referencedColumns: ['id']
          },
        ]
      }
      sales: {
        Row: {
          id: string
          sold_at: string
          channel: string | null
          customer_id: string | null
          order_id: string | null
          method: string | null
          list_total: number
          discount: number
          amount: number
          operator_id: string | null
          note: string | null
          source_tx_id: string | null
          voided_at: string | null
          voided_by: string | null
          void_reason: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          sold_at?: string
          channel?: string | null
          customer_id?: string | null
          order_id?: string | null
          method?: string | null
          list_total?: number
          discount?: number
          amount: number
          operator_id?: string | null
          note?: string | null
          source_tx_id?: string | null
          voided_at?: string | null
          voided_by?: string | null
          void_reason?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          sold_at?: string
          channel?: string | null
          customer_id?: string | null
          order_id?: string | null
          method?: string | null
          list_total?: number
          discount?: number
          amount?: number
          operator_id?: string | null
          note?: string | null
          source_tx_id?: string | null
          voided_at?: string | null
          voided_by?: string | null
          void_reason?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'sales_customer_id_fkey'
            columns: ['customer_id']
            isOneToOne: false
            referencedRelation: 'customers'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'sales_order_id_fkey'
            columns: ['order_id']
            isOneToOne: true
            referencedRelation: 'orders'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'sales_operator_id_fkey'
            columns: ['operator_id']
            isOneToOne: false
            referencedRelation: 'operators'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'sales_voided_by_fkey'
            columns: ['voided_by']
            isOneToOne: false
            referencedRelation: 'operators'
            referencedColumns: ['id']
          },
        ]
      }
      sale_items: {
        Row: {
          id: string
          sale_id: string
          position: number
          product_id: string | null
          description: string
          quantity: number
          list_unit_price: number
          unit_price: number
        }
        Insert: {
          id?: string
          sale_id: string
          position?: number
          product_id?: string | null
          description: string
          quantity: number
          list_unit_price: number
          unit_price: number
        }
        Update: {
          id?: string
          sale_id?: string
          position?: number
          product_id?: string | null
          description?: string
          quantity?: number
          list_unit_price?: number
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: 'sale_items_sale_id_fkey'
            columns: ['sale_id']
            isOneToOne: false
            referencedRelation: 'sales'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'sale_items_product_id_fkey'
            columns: ['product_id']
            isOneToOne: false
            referencedRelation: 'products'
            referencedColumns: ['id']
          },
        ]
      }
      sale_log: {
        Row: {
          id: string
          sale_id: string
          operator_id: string | null
          kind: string
          reason: string | null
          before: Json | null
          after: Json | null
          created_at: string
        }
        Insert: {
          id?: string
          sale_id: string
          operator_id?: string | null
          kind: string
          reason?: string | null
          before?: Json | null
          after?: Json | null
          created_at?: string
        }
        Update: {
          id?: string
          sale_id?: string
          operator_id?: string | null
          kind?: string
          reason?: string | null
          before?: Json | null
          after?: Json | null
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'sale_log_sale_id_fkey'
            columns: ['sale_id']
            isOneToOne: false
            referencedRelation: 'sales'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'sale_log_operator_id_fkey'
            columns: ['operator_id']
            isOneToOne: false
            referencedRelation: 'operators'
            referencedColumns: ['id']
          },
        ]
      }
      saved_searches: {
        Row: {
          id: string
          name: string
          query: string
          resource_ids: string[]
          collection_id: string | null
          last_used_at: string | null
          created_by: string | null
          created_at: string
        }
        Insert: {
          id?: string
          name: string
          query: string
          resource_ids?: string[]
          collection_id?: string | null
          last_used_at?: string | null
          created_by?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          name?: string
          query?: string
          resource_ids?: string[]
          collection_id?: string | null
          last_used_at?: string | null
          created_by?: string | null
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'saved_searches_collection_id_fkey'
            columns: ['collection_id']
            isOneToOne: false
            referencedRelation: 'idea_collections'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'saved_searches_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'operators'
            referencedColumns: ['id']
          },
        ]
      }
      profiles: {
        Row: {
          id: string
          role: string
          created_at: string
        }
        Insert: {
          id: string
          role?: string
          created_at?: string
        }
        Update: {
          id?: string
          role?: string
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'profiles_id_fkey'
            columns: ['id']
            isOneToOne: true
            referencedRelation: 'users'
            referencedColumns: ['id']
          },
        ]
      }
      smoke: {
        Row: {
          id: string
          created_at: string
        }
        Insert: {
          id?: string
          created_at?: string
        }
        Update: {
          id?: string
          created_at?: string
        }
        Relationships: []
      }
      transactions: {
        Row: {
          id: string
          type: Database['public']['Enums']['transaction_type']
          order_id: string | null
          amount: number
          payment_account: string | null
          method: string | null
          note: string | null
          transacted_at: string
          created_at: string
          updated_at: string
          inventory_id: string | null
          quantity_grams: number | null
          product_id: string | null
          quantity: number | null
          customer_id: string | null
          payment_kind: string | null
          operator_id: string | null
          voided_at: string | null
          voided_by: string | null
          void_reason: string | null
        }
        Insert: {
          id?: string
          type: Database['public']['Enums']['transaction_type']
          order_id?: string | null
          amount: number
          payment_account?: string | null
          method?: string | null
          note?: string | null
          transacted_at?: string
          created_at?: string
          updated_at?: string
          inventory_id?: string | null
          quantity_grams?: number | null
          product_id?: string | null
          quantity?: number | null
          customer_id?: string | null
          payment_kind?: string | null
          operator_id?: string | null
          voided_at?: string | null
          voided_by?: string | null
          void_reason?: string | null
        }
        Update: {
          id?: string
          type?: Database['public']['Enums']['transaction_type']
          order_id?: string | null
          amount?: number
          payment_account?: string | null
          method?: string | null
          note?: string | null
          transacted_at?: string
          created_at?: string
          updated_at?: string
          inventory_id?: string | null
          quantity_grams?: number | null
          product_id?: string | null
          quantity?: number | null
          customer_id?: string | null
          payment_kind?: string | null
          operator_id?: string | null
          voided_at?: string | null
          voided_by?: string | null
          void_reason?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'transactions_customer_id_fkey'
            columns: ['customer_id']
            isOneToOne: false
            referencedRelation: 'customers'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'transactions_inventory_id_fkey'
            columns: ['inventory_id']
            isOneToOne: false
            referencedRelation: 'inventory'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'transactions_operator_id_fkey'
            columns: ['operator_id']
            isOneToOne: false
            referencedRelation: 'operators'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'transactions_order_id_fkey'
            columns: ['order_id']
            isOneToOne: false
            referencedRelation: 'orders'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'transactions_product_id_fkey'
            columns: ['product_id']
            isOneToOne: false
            referencedRelation: 'products'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'transactions_voided_by_fkey'
            columns: ['voided_by']
            isOneToOne: false
            referencedRelation: 'operators'
            referencedColumns: ['id']
          },
        ]
      }
      printer_status: {
        Row: {
          file_name: string | null
          printer_id: string
          progress: number | null
          remaining_seconds: number | null
          state: string
          updated_at: string
        }
        Insert: {
          file_name?: string | null
          printer_id: string
          progress?: number | null
          remaining_seconds?: number | null
          state: string
          updated_at?: string
        }
        Update: {
          file_name?: string | null
          printer_id?: string
          progress?: number | null
          remaining_seconds?: number | null
          state?: string
          updated_at?: string
        }
        Relationships: []
      }
      printers: {
        Row: {
          id: string
          name: string
          model: string
          machine_group: string
          active: boolean
          position: number
          loaded: Json
          created_at: string
        }
        Insert: {
          id?: string
          name: string
          model: string
          machine_group: string
          active?: boolean
          position?: number
          loaded?: Json
          created_at?: string
        }
        Update: {
          id?: string
          name?: string
          model?: string
          machine_group?: string
          active?: boolean
          position?: number
          loaded?: Json
          created_at?: string
        }
        Relationships: []
      }
      print_jobs: {
        Row: {
          id: string
          printer_id: string
          order_id: string | null
          plate_id: string | null
          product_id: string | null
          task_id: string | null
          label: string
          quantity: number
          print_seconds: number
          filaments: Json
          started_at: string
          expected_end: string
          ended_at: string | null
          result: string | null
          started_by: string | null
          ended_by: string | null
        }
        Insert: {
          id?: string
          printer_id: string
          order_id?: string | null
          plate_id?: string | null
          product_id?: string | null
          task_id?: string | null
          label: string
          quantity?: number
          print_seconds: number
          filaments?: Json
          started_at?: string
          expected_end: string
          ended_at?: string | null
          result?: string | null
          started_by?: string | null
          ended_by?: string | null
        }
        Update: {
          id?: string
          printer_id?: string
          order_id?: string | null
          plate_id?: string | null
          product_id?: string | null
          task_id?: string | null
          label?: string
          quantity?: number
          print_seconds?: number
          filaments?: Json
          started_at?: string
          expected_end?: string
          ended_at?: string | null
          result?: string | null
          started_by?: string | null
          ended_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'print_jobs_printer_id_fkey'
            columns: ['printer_id']
            isOneToOne: false
            referencedRelation: 'printers'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'print_jobs_order_id_fkey'
            columns: ['order_id']
            isOneToOne: false
            referencedRelation: 'orders'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'print_jobs_plate_id_fkey'
            columns: ['plate_id']
            isOneToOne: false
            referencedRelation: 'order_plates'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'print_jobs_product_id_fkey'
            columns: ['product_id']
            isOneToOne: false
            referencedRelation: 'products'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'print_jobs_started_by_fkey'
            columns: ['started_by']
            isOneToOne: false
            referencedRelation: 'operators'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'print_jobs_ended_by_fkey'
            columns: ['ended_by']
            isOneToOne: false
            referencedRelation: 'operators'
            referencedColumns: ['id']
          },
        ]
      }
      workshop_capacity: {
        Row: {
          id: boolean
          use_pct: number
          target_pct: number
          hours_chico: number
          hours_mediano: number
          hours_grande: number
          hours_muy_grande: number
          open_from: string
          open_to: string
          open_days: number[]
          updated_by: string | null
          updated_at: string
        }
        Insert: {
          id?: boolean
          use_pct?: number
          target_pct?: number
          hours_chico?: number
          hours_mediano?: number
          hours_grande?: number
          hours_muy_grande?: number
          open_from?: string
          open_to?: string
          open_days?: number[]
          updated_by?: string | null
          updated_at?: string
        }
        Update: {
          id?: boolean
          use_pct?: number
          target_pct?: number
          hours_chico?: number
          hours_mediano?: number
          hours_grande?: number
          hours_muy_grande?: number
          open_from?: string
          open_to?: string
          open_days?: number[]
          updated_by?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'workshop_capacity_updated_by_fkey'
            columns: ['updated_by']
            isOneToOne: false
            referencedRelation: 'operators'
            referencedColumns: ['id']
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      set_workshop_capacity: {
        Args: { p_values: Json; p_admin: string; p_admin_pin: string }
        Returns: Database['public']['Tables']['workshop_capacity']['Row']
      }
      start_print_job: {
        Args: {
          p_printer: string
          p_operator: string | null
          p_plate?: string | null
          p_order?: string | null
          p_product?: string | null
          p_label?: string | null
          p_seconds?: number | null
          p_quantity?: number
        }
        Returns: Database['public']['Tables']['print_jobs']['Row']
      }
      finish_print_job: {
        Args: { p_job: string; p_result: string; p_operator: string | null }
        Returns: Database['public']['Tables']['print_jobs']['Row']
      }
      is_admin: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      operator_login: {
        Args: { p_operator: string; p_pin: string }
        Returns: Json
      }
      operator_touch: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      operator_logout: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      verify_operator_pin: {
        Args: { p_operator: string; p_pin: string }
        Returns: boolean
      }
      create_operator: {
        Args: {
          p_name: string
          p_initials: string
          p_color: string
          p_role: string
          p_pin: string
          p_admin?: string | null
          p_admin_pin?: string | null
        }
        Returns: string
      }
      set_operator_products: {
        Args: {
          p_operator: string
          p_value: boolean
          p_admin: string
          p_admin_pin: string
        }
        Returns: undefined
      }
      set_operator_pin: {
        Args: {
          p_operator: string
          p_new_pin: string
          p_admin: string
          p_admin_pin: string
        }
        Returns: undefined
      }
      move_product_stock: {
        Args: {
          p_product: string
          p_delta: number
          p_operator: string
          p_note?: string | null
        }
        Returns: Database['public']['Tables']['products']['Row']
      }
      list_product_log: {
        Args: {
          p_operator: string
          p_before?: string | null
          p_limit?: number
        }
        Returns: Database['public']['Tables']['product_log']['Row'][]
      }
      move_filament: {
        Args: {
          p_color: string
          p_refill: boolean
          p_delta: number
          p_kind: string
          p_operator: string | null
          p_note?: string | null
        }
        Returns: Database['public']['Tables']['filament_colors']['Row']
      }
      adjust_filament: {
        Args: {
          p_color: string
          p_delta: number
          p_note: string
          p_operator: string
          p_refill: boolean
        }
        Returns: Database['public']['Tables']['filament_colors']['Row']
      }
      sell_filament: {
        Args: {
          p_color: string
          p_customer?: string | null
          p_operator: string
          p_payment: string
          p_qty: number
          p_refill: boolean
        }
        Returns: Database['public']['Tables']['filament_sales']['Row']
      }
      set_piece_grams: {
        Args: {
          p_grams: number | null
          p_operator: string | null
          p_task: string
        }
        Returns: number
      }
      set_open_filament: {
        Args: {
          p_color: string
          p_grams: number
          p_operator: string | null
        }
        Returns: Database['public']['Tables']['filament_colors']['Row']
      }
      take_filament: {
        Args: {
          p_color: string
          p_kind: string
          p_note?: string | null
          p_operator: string
          p_qty: number
          p_refill: boolean
        }
        Returns: Database['public']['Tables']['filament_colors']['Row']
      }
      register_order_payment: {
        Args: {
          p_order: string
          p_amount: number
          p_method: string
          p_operator: string
          p_note?: string | null
        }
        Returns: Database['public']['Tables']['transactions']['Row']
      }
      create_sale: {
        Args: { p: Json; p_operator: string }
        Returns: string
      }
      edit_sale: {
        Args: { p_sale: string; p: Json; p_operator: string }
        Returns: string
      }
      void_sale: {
        Args: { p_sale: string; p_operator: string; p_reason: string }
        Returns: string
      }
      void_order_payment: {
        Args: { p_tx: string; p_operator: string; p_reason: string }
        Returns: Database['public']['Tables']['transactions']['Row']
      }
      void_filament_sale: {
        Args: { p_operator: string; p_reason: string; p_sale: string }
        Returns: Database['public']['Tables']['filament_sales']['Row']
      }
      submit_stock_count: {
        Args: { p_operator: string; p_items: Json }
        Returns: Database['public']['Tables']['stock_counts']['Row']
      }
      resolve_stock_count: {
        Args: { p_count: string; p_operator: string; p_approve: boolean }
        Returns: Database['public']['Tables']['stock_counts']['Row']
      }
      increment_task: {
        Args: { p_task: string; p_delta: number; p_operator: string | null }
        Returns: Database['public']['Tables']['order_production_tasks']['Row']
      }
      log_order_event: {
        Args: {
          p_order: string
          p_operator: string | null
          p_kind: string
          p_label: string
          p_delta?: number | null
        }
        Returns: undefined
      }
      register_task_failure: {
        Args: { p_task: string; p_operator: string | null }
        Returns: undefined
      }
      cash_entries: {
        Args: { p_from: string; p_to: string }
        Returns: {
          at: string
          source: string
          ref_id: string
          order_id: string | null
          kind: string
          label: string
          method: string | null
          amount: number
          operator_id: string | null
        }[]
      }
      cash_expected: {
        Args: { p_at?: string | null; p_method?: string }
        Returns: {
          expected: number
          base: number
          since: string | null
          cash_in: number
          cash_out: number
        }[]
      }
      cash_counts_between: {
        Args: { p_from: string; p_to: string }
        Returns: {
          id: string
          at: string
          method: string
          counted: number
          expected: number
          difference: number
          note: string | null
          operator_id: string | null
          voided_at: string | null
          void_reason: string | null
          expected_now: number
        }[]
      }
      register_cash_movement: {
        Args: {
          p_kind: string
          p_amount: number
          p_reason: string
          p_operator: string
          p_order?: string
          p_sale?: string
          p_method?: string
          p_to_method?: string
        }
        Returns: Database['public']['Tables']['cash_movements']['Row']
      }
      void_cash_movement: {
        Args: { p_id: string; p_operator: string; p_reason: string }
        Returns: Database['public']['Tables']['cash_movements']['Row']
      }
      register_cash_count: {
        Args: {
          p_counted: number
          p_operator: string
          p_note?: string
          p_method?: string
        }
        Returns: Database['public']['Tables']['cash_counts']['Row']
      }
      cash_open_orders: {
        Args: Record<PropertyKey, never>
        Returns: {
          order_id: string
          title: string
          status: string
          paid: number
          pending_balance: number
        }[]
      }
      void_cash_count: {
        Args: { p_id: string; p_operator: string; p_reason: string }
        Returns: Database['public']['Tables']['cash_counts']['Row']
      }
    }
    Enums: {
      order_status:
        | 'new'
        | 'in_queue'
        | 'printing'
        | 'post_processing'
        | 'finished'
        | 'delivered'
        | 'cancelled'
      transaction_type: '3d_service' | 'supplies_sale' | 'product_sale'
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DefaultSchema = Database[Extract<keyof Database, 'public'>]

export type Tables<
  PublicTableNameOrOptions extends
    | keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    | { schema: keyof Database },
  TableName extends (PublicTableNameOrOptions extends { schema: keyof Database }
    ? keyof (Database[PublicTableNameOrOptions['schema']]['Tables'] &
        Database[PublicTableNameOrOptions['schema']]['Views'])
    : never) = never,
> = PublicTableNameOrOptions extends { schema: keyof Database }
  ? (Database[PublicTableNameOrOptions['schema']]['Tables'] &
      Database[PublicTableNameOrOptions['schema']]['Views'])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : PublicTableNameOrOptions extends keyof (DefaultSchema['Tables'] &
        DefaultSchema['Views'])
    ? (DefaultSchema['Tables'] &
        DefaultSchema['Views'])[PublicTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  PublicTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof Database },
  TableName extends (PublicTableNameOrOptions extends { schema: keyof Database }
    ? keyof Database[PublicTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = PublicTableNameOrOptions extends { schema: keyof Database }
  ? Database[PublicTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : PublicTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][PublicTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  PublicTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof Database },
  TableName extends (PublicTableNameOrOptions extends { schema: keyof Database }
    ? keyof Database[PublicTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = PublicTableNameOrOptions extends { schema: keyof Database }
  ? Database[PublicTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : PublicTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][PublicTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  PublicEnumNameOrOptions extends
    keyof DefaultSchema['Enums'] | { schema: keyof Database },
  EnumName extends (PublicEnumNameOrOptions extends { schema: keyof Database }
    ? keyof Database[PublicEnumNameOrOptions['schema']]['Enums']
    : never) = never,
> = PublicEnumNameOrOptions extends { schema: keyof Database }
  ? Database[PublicEnumNameOrOptions['schema']]['Enums'][EnumName]
  : PublicEnumNameOrOptions extends keyof DefaultSchema['Enums']
    ? DefaultSchema['Enums'][PublicEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema['CompositeTypes'] | { schema: keyof Database },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof Database
  }
    ? keyof Database[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes']
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends { schema: keyof Database }
  ? Database[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes'][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema['CompositeTypes']
    ? DefaultSchema['CompositeTypes'][PublicCompositeTypeNameOrOptions]
    : never

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  graphql_public: {
    Tables: {
      [_ in never]: never;
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      graphql: {
        Args: { extensions?: Json; operationName?: string; query?: string; variables?: Json };
        Returns: Json;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
  public: {
    Tables: {
      books: {
        Row: {
          authors: string[];
          cover_url: string | null;
          created_at: string;
          external_id: string | null;
          external_source: string;
          genres: string[];
          id: string;
          isbn13: string | null;
          pages: number | null;
          published_year: number | null;
          publisher: string | null;
          search_vector: unknown;
          slug: string;
          title: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          authors?: string[];
          cover_url?: string | null;
          created_at?: string;
          external_id?: string | null;
          external_source?: string;
          genres?: string[];
          id?: string;
          isbn13?: string | null;
          pages?: number | null;
          published_year?: number | null;
          publisher?: string | null;
          search_vector?: unknown;
          slug: string;
          title: string;
          updated_at?: string;
        };
        Update: {
          authors?: string[];
          cover_url?: string | null;
          created_at?: string;
          external_id?: string | null;
          external_source?: string;
          genres?: string[];
          id?: string;
          isbn13?: string | null;
          pages?: number | null;
          published_year?: number | null;
          publisher?: string | null;
          search_vector?: unknown;
          slug?: string;
          title?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      profiles: {
        Row: {
          avatar_url: string | null;
          bio: string | null;
          city: string | null;
          created_at: string;
          display_name: string;
          id: string;
          updated_at: string;
          username: string | null;
        };
        ComputedFields: never;
        Insert: {
          avatar_url?: string | null;
          bio?: string | null;
          city?: string | null;
          created_at?: string;
          display_name?: string;
          id: string;
          updated_at?: string;
          username?: string | null;
        };
        Update: {
          avatar_url?: string | null;
          bio?: string | null;
          city?: string | null;
          created_at?: string;
          display_name?: string;
          id?: string;
          updated_at?: string;
          username?: string | null;
        };
        Relationships: [];
      };
      reviews: {
        Row: {
          body: string | null;
          book_id: string;
          created_at: string;
          rating: number;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          body?: string | null;
          book_id: string;
          created_at?: string;
          rating: number;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          body?: string | null;
          book_id?: string;
          created_at?: string;
          rating?: number;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'reviews_book_id_fkey';
            columns: ['book_id'];
            isOneToOne: false;
            referencedRelation: 'book_cards';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'reviews_book_id_fkey';
            columns: ['book_id'];
            isOneToOne: false;
            referencedRelation: 'book_stats';
            referencedColumns: ['book_id'];
          },
          {
            foreignKeyName: 'reviews_book_id_fkey';
            columns: ['book_id'];
            isOneToOne: false;
            referencedRelation: 'books';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'reviews_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'reviews_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'reader_cards';
            referencedColumns: ['id'];
          },
        ];
      };
      user_books: {
        Row: {
          available_for_trade: boolean;
          book_id: string;
          condition: string | null;
          created_at: string;
          notes: string | null;
          read: boolean;
          status: string;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          available_for_trade?: boolean;
          book_id: string;
          condition?: string | null;
          created_at?: string;
          notes?: string | null;
          read?: boolean;
          status: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          available_for_trade?: boolean;
          book_id?: string;
          condition?: string | null;
          created_at?: string;
          notes?: string | null;
          read?: boolean;
          status?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'user_books_book_id_fkey';
            columns: ['book_id'];
            isOneToOne: false;
            referencedRelation: 'book_cards';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'user_books_book_id_fkey';
            columns: ['book_id'];
            isOneToOne: false;
            referencedRelation: 'book_stats';
            referencedColumns: ['book_id'];
          },
          {
            foreignKeyName: 'user_books_book_id_fkey';
            columns: ['book_id'];
            isOneToOne: false;
            referencedRelation: 'books';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'user_books_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'user_books_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'reader_cards';
            referencedColumns: ['id'];
          },
        ];
      };
    };
    Views: {
      book_cards: {
        Row: {
          authors: string[];
          avg_rating: number | null;
          cover_url: string | null;
          created_at: string;
          genres: string[];
          id: string;
          isbn13: string | null;
          owner_count: number | null;
          published_year: number | null;
          review_count: number | null;
          search_vector: unknown;
          slug: string;
          title: string;
          wishlist_count: number | null;
        };
        ComputedFields: never;
        Relationships: [];
      };
      book_stats: {
        Row: {
          avg_rating: number | null;
          book_id: string;
          for_trade_count: number | null;
          owner_count: number | null;
          review_count: number | null;
          wishlist_count: number | null;
        };
        ComputedFields: never;
        Relationships: [];
      };
      genre_counts: {
        Row: {
          book_count: number | null;
          genre: string | null;
        };
        ComputedFields: never;
        Relationships: [];
      };
      reader_cards: {
        Row: {
          avatar_url: string | null;
          book_count: number | null;
          city: string | null;
          city_key: string | null;
          created_at: string;
          display_name: string;
          id: string;
          owned_count: number | null;
          read_count: number | null;
          review_count: number | null;
          search_text: string | null;
          trade_count: number | null;
          username: string | null;
          wishlist_count: number | null;
        };
        ComputedFields: never;
        Relationships: [];
      };
      shelf_entries: {
        Row: {
          authors: string[];
          available_for_trade: boolean;
          book_id: string;
          cover_url: string | null;
          created_at: string;
          rating: number | null;
          read: boolean;
          search_vector: unknown;
          slug: string;
          status: string;
          title: string;
          user_id: string;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: 'user_books_book_id_fkey';
            columns: ['book_id'];
            isOneToOne: false;
            referencedRelation: 'book_cards';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'user_books_book_id_fkey';
            columns: ['book_id'];
            isOneToOne: false;
            referencedRelation: 'book_stats';
            referencedColumns: ['book_id'];
          },
          {
            foreignKeyName: 'user_books_book_id_fkey';
            columns: ['book_id'];
            isOneToOne: false;
            referencedRelation: 'books';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'user_books_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'user_books_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'reader_cards';
            referencedColumns: ['id'];
          },
        ];
      };
      site_totals: {
        Row: {
          book_count: number | null;
          owned_count: number | null;
          rating_count: number | null;
          reader_count: number | null;
          review_count: number | null;
        };
        ComputedFields: never;
        Relationships: [];
      };
    };
    Functions: {
      book_genres: { Args: Record<PropertyKey, never>; Returns: string[] };
      immutable_unaccent: { Args: { value: string }; Returns: string };
      reader_search_text: {
        Args: { city: string; display_name: string; username: string };
        Returns: string;
      };
      similar_readers: {
        Args: Record<PropertyKey, never>;
        Returns: {
          avatar_url: string;
          city: string;
          display_name: string;
          id: string;
          match: number;
          shared_count: number;
          username: string;
        }[];
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, 'public'>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    ? (DefaultSchema['Tables'] & DefaultSchema['Views'])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema['Enums'] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums']
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums'][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema['Enums']
    ? DefaultSchema['Enums'][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema['CompositeTypes'] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes']
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes'][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema['CompositeTypes']
    ? DefaultSchema['CompositeTypes'][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {},
  },
} as const;

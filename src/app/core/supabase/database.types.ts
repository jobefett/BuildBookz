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
      blocks: {
        Row: {
          blocked_id: string;
          blocker_id: string;
          created_at: string;
        };
        ComputedFields: never;
        Insert: {
          blocked_id: string;
          blocker_id: string;
          created_at?: string;
        };
        Update: {
          blocked_id?: string;
          blocker_id?: string;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'blocks_blocked_id_fkey';
            columns: ['blocked_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'blocks_blocked_id_fkey';
            columns: ['blocked_id'];
            isOneToOne: false;
            referencedRelation: 'reader_cards';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'blocks_blocked_id_fkey';
            columns: ['blocked_id'];
            isOneToOne: false;
            referencedRelation: 'trade_cards';
            referencedColumns: ['other_id'];
          },
          {
            foreignKeyName: 'blocks_blocker_id_fkey';
            columns: ['blocker_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'blocks_blocker_id_fkey';
            columns: ['blocker_id'];
            isOneToOne: false;
            referencedRelation: 'reader_cards';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'blocks_blocker_id_fkey';
            columns: ['blocker_id'];
            isOneToOne: false;
            referencedRelation: 'trade_cards';
            referencedColumns: ['other_id'];
          },
        ];
      };
      books: {
        Row: {
          added_by: string | null;
          authors: string[];
          cover_c1: string | null;
          cover_c2: string | null;
          cover_url: string | null;
          created_at: string;
          drawn: Json | null;
          external_id: string | null;
          external_source: string;
          first_year: number | null;
          genres: string[];
          id: string;
          isbn13: string | null;
          language: string | null;
          match_key: string | null;
          other_cover_shown: boolean;
          other_cover_url: string | null;
          pages: number | null;
          published_year: number | null;
          publisher: string | null;
          search_vector: unknown;
          series: string | null;
          slug: string;
          story_id: string;
          title: string;
          updated_at: string;
          work_id: string | null;
          work_title: string | null;
        };
        ComputedFields: never;
        Insert: {
          added_by?: string | null;
          authors?: string[];
          cover_c1?: string | null;
          cover_c2?: string | null;
          cover_url?: string | null;
          created_at?: string;
          drawn?: never;
          external_id?: string | null;
          external_source?: string;
          first_year?: number | null;
          genres?: string[];
          id?: string;
          isbn13?: string | null;
          language?: string | null;
          match_key?: never;
          other_cover_shown?: boolean;
          other_cover_url?: string | null;
          pages?: number | null;
          published_year?: number | null;
          publisher?: string | null;
          search_vector?: unknown;
          series?: string | null;
          slug: string;
          story_id: string;
          title: string;
          updated_at?: string;
          work_id?: string | null;
          work_title?: string | null;
        };
        Update: {
          added_by?: string | null;
          authors?: string[];
          cover_c1?: string | null;
          cover_c2?: string | null;
          cover_url?: string | null;
          created_at?: string;
          drawn?: never;
          external_id?: string | null;
          external_source?: string;
          first_year?: number | null;
          genres?: string[];
          id?: string;
          isbn13?: string | null;
          language?: string | null;
          match_key?: never;
          other_cover_shown?: boolean;
          other_cover_url?: string | null;
          pages?: number | null;
          published_year?: number | null;
          publisher?: string | null;
          search_vector?: unknown;
          series?: string | null;
          slug?: string;
          story_id?: string;
          title?: string;
          updated_at?: string;
          work_id?: string | null;
          work_title?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'books_added_by_fkey';
            columns: ['added_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'books_added_by_fkey';
            columns: ['added_by'];
            isOneToOne: false;
            referencedRelation: 'reader_cards';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'books_added_by_fkey';
            columns: ['added_by'];
            isOneToOne: false;
            referencedRelation: 'trade_cards';
            referencedColumns: ['other_id'];
          },
          {
            foreignKeyName: 'books_story_id_fkey';
            columns: ['story_id'];
            isOneToOne: false;
            referencedRelation: 'book_cards';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'books_story_id_fkey';
            columns: ['story_id'];
            isOneToOne: false;
            referencedRelation: 'book_stats';
            referencedColumns: ['book_id'];
          },
          {
            foreignKeyName: 'books_story_id_fkey';
            columns: ['story_id'];
            isOneToOne: false;
            referencedRelation: 'books';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'books_story_id_fkey';
            columns: ['story_id'];
            isOneToOne: false;
            referencedRelation: 'trade_board';
            referencedColumns: ['book_id'];
          },
        ];
      };
      conversation_reads: {
        Row: {
          other_id: string;
          read_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          other_id: string;
          read_at?: string;
          user_id: string;
        };
        Update: {
          other_id?: string;
          read_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'conversation_reads_other_id_fkey';
            columns: ['other_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'conversation_reads_other_id_fkey';
            columns: ['other_id'];
            isOneToOne: false;
            referencedRelation: 'reader_cards';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'conversation_reads_other_id_fkey';
            columns: ['other_id'];
            isOneToOne: false;
            referencedRelation: 'trade_cards';
            referencedColumns: ['other_id'];
          },
          {
            foreignKeyName: 'conversation_reads_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'conversation_reads_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'reader_cards';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'conversation_reads_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'trade_cards';
            referencedColumns: ['other_id'];
          },
        ];
      };
      friendships: {
        Row: {
          accepted_at: string | null;
          addressee_id: string;
          created_at: string;
          requester_id: string;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          accepted_at?: string | null;
          addressee_id: string;
          created_at?: string;
          requester_id: string;
          status?: string;
        };
        Update: {
          accepted_at?: string | null;
          addressee_id?: string;
          created_at?: string;
          requester_id?: string;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'friendships_addressee_id_fkey';
            columns: ['addressee_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'friendships_addressee_id_fkey';
            columns: ['addressee_id'];
            isOneToOne: false;
            referencedRelation: 'reader_cards';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'friendships_addressee_id_fkey';
            columns: ['addressee_id'];
            isOneToOne: false;
            referencedRelation: 'trade_cards';
            referencedColumns: ['other_id'];
          },
          {
            foreignKeyName: 'friendships_requester_id_fkey';
            columns: ['requester_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'friendships_requester_id_fkey';
            columns: ['requester_id'];
            isOneToOne: false;
            referencedRelation: 'reader_cards';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'friendships_requester_id_fkey';
            columns: ['requester_id'];
            isOneToOne: false;
            referencedRelation: 'trade_cards';
            referencedColumns: ['other_id'];
          },
        ];
      };
      lookup_usage: {
        Row: {
          kind: string;
          reader_id: string;
          seconds: number;
          started_at: string;
          used: number;
        };
        ComputedFields: never;
        Insert: {
          kind: string;
          reader_id: string;
          seconds: number;
          started_at: string;
          used: number;
        };
        Update: {
          kind?: string;
          reader_id?: string;
          seconds?: number;
          started_at?: string;
          used?: number;
        };
        Relationships: [];
      };
      messages: {
        Row: {
          body: string | null;
          created_at: string;
          deleted_at: string | null;
          id: string;
          recipient_id: string;
          sender_id: string;
        };
        ComputedFields: never;
        Insert: {
          body?: string | null;
          created_at?: string;
          deleted_at?: string | null;
          id?: string;
          recipient_id: string;
          sender_id: string;
        };
        Update: {
          body?: string | null;
          created_at?: string;
          deleted_at?: string | null;
          id?: string;
          recipient_id?: string;
          sender_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'messages_recipient_id_fkey';
            columns: ['recipient_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'messages_recipient_id_fkey';
            columns: ['recipient_id'];
            isOneToOne: false;
            referencedRelation: 'reader_cards';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'messages_recipient_id_fkey';
            columns: ['recipient_id'];
            isOneToOne: false;
            referencedRelation: 'trade_cards';
            referencedColumns: ['other_id'];
          },
          {
            foreignKeyName: 'messages_sender_id_fkey';
            columns: ['sender_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'messages_sender_id_fkey';
            columns: ['sender_id'];
            isOneToOne: false;
            referencedRelation: 'reader_cards';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'messages_sender_id_fkey';
            columns: ['sender_id'];
            isOneToOne: false;
            referencedRelation: 'trade_cards';
            referencedColumns: ['other_id'];
          },
        ];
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
      reports: {
        Row: {
          author: string;
          author_id: string | null;
          book_id: string | null;
          content: string;
          created_at: string;
          decided_at: string | null;
          decision: Database['public']['Enums']['report_decision'] | null;
          explanation: string | null;
          id: number;
          kind: string;
          mail: string | null;
          mail_at: string;
          mail_tries: number;
          message_id: string | null;
          note: string | null;
          noticed_at: string | null;
          page: string | null;
          picture: string | null;
          reason: string;
          removed_before: number;
          reporter: string;
          reporter_id: string;
          sender: string;
          tell_author: boolean;
        };
        ComputedFields: never;
        Insert: {
          author: string;
          author_id?: string | null;
          book_id?: string | null;
          content: string;
          created_at?: string;
          decided_at?: string | null;
          decision?: Database['public']['Enums']['report_decision'] | null;
          explanation?: string | null;
          id?: never;
          kind: string;
          mail?: string | null;
          mail_at?: string;
          mail_tries?: number;
          message_id?: string | null;
          note?: string | null;
          noticed_at?: string | null;
          page?: string | null;
          picture?: string | null;
          reason: string;
          removed_before?: number;
          reporter: string;
          reporter_id: string;
          sender: string;
          tell_author?: boolean;
        };
        Update: {
          author?: string;
          author_id?: string | null;
          book_id?: string | null;
          content?: string;
          created_at?: string;
          decided_at?: string | null;
          decision?: Database['public']['Enums']['report_decision'] | null;
          explanation?: string | null;
          id?: never;
          kind?: string;
          mail?: string | null;
          mail_at?: string;
          mail_tries?: number;
          message_id?: string | null;
          note?: string | null;
          noticed_at?: string | null;
          page?: string | null;
          picture?: string | null;
          reason?: string;
          removed_before?: number;
          reporter?: string;
          reporter_id?: string;
          sender?: string;
          tell_author?: boolean;
        };
        Relationships: [
          {
            foreignKeyName: 'reports_author_id_fkey';
            columns: ['author_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'reports_author_id_fkey';
            columns: ['author_id'];
            isOneToOne: false;
            referencedRelation: 'reader_cards';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'reports_author_id_fkey';
            columns: ['author_id'];
            isOneToOne: false;
            referencedRelation: 'trade_cards';
            referencedColumns: ['other_id'];
          },
          {
            foreignKeyName: 'reports_book_id_fkey';
            columns: ['book_id'];
            isOneToOne: false;
            referencedRelation: 'book_cards';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'reports_book_id_fkey';
            columns: ['book_id'];
            isOneToOne: false;
            referencedRelation: 'book_stats';
            referencedColumns: ['book_id'];
          },
          {
            foreignKeyName: 'reports_book_id_fkey';
            columns: ['book_id'];
            isOneToOne: false;
            referencedRelation: 'books';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'reports_book_id_fkey';
            columns: ['book_id'];
            isOneToOne: false;
            referencedRelation: 'trade_board';
            referencedColumns: ['book_id'];
          },
          {
            foreignKeyName: 'reports_message_id_fkey';
            columns: ['message_id'];
            isOneToOne: false;
            referencedRelation: 'messages';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'reports_reporter_id_fkey';
            columns: ['reporter_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'reports_reporter_id_fkey';
            columns: ['reporter_id'];
            isOneToOne: false;
            referencedRelation: 'reader_cards';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'reports_reporter_id_fkey';
            columns: ['reporter_id'];
            isOneToOne: false;
            referencedRelation: 'trade_cards';
            referencedColumns: ['other_id'];
          },
        ];
      };
      reviews: {
        Row: {
          body: string | null;
          book_id: string;
          created_at: string;
          rating: number;
          story_id: string;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          body?: string | null;
          book_id: string;
          created_at?: string;
          rating: number;
          story_id: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          body?: string | null;
          book_id?: string;
          created_at?: string;
          rating?: number;
          story_id?: string;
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
            foreignKeyName: 'reviews_book_id_fkey';
            columns: ['book_id'];
            isOneToOne: false;
            referencedRelation: 'trade_board';
            referencedColumns: ['book_id'];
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
          {
            foreignKeyName: 'reviews_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'trade_cards';
            referencedColumns: ['other_id'];
          },
        ];
      };
      title_lookups: {
        Row: {
          author: string | null;
          checked_at: string;
          original_title: string | null;
          title: string;
          work_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          author?: string | null;
          checked_at?: string;
          original_title?: string | null;
          title: string;
          work_id?: string | null;
        };
        Update: {
          author?: string | null;
          checked_at?: string;
          original_title?: string | null;
          title?: string;
          work_id?: string | null;
        };
        Relationships: [];
      };
      trade_contacts: {
        Row: {
          contact: string;
          created_at: string;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          contact: string;
          created_at?: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          contact?: string;
          created_at?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'trade_contacts_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: true;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'trade_contacts_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: true;
            referencedRelation: 'reader_cards';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'trade_contacts_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: true;
            referencedRelation: 'trade_cards';
            referencedColumns: ['other_id'];
          },
        ];
      };
      trade_requests: {
        Row: {
          answered_at: string | null;
          book_id: string;
          created_at: string;
          failed_by: string | null;
          failed_note: string | null;
          failed_reason: string | null;
          gift: boolean;
          id: string;
          initiator: string;
          note: string | null;
          offered_book_id: string | null;
          owner_done_at: string | null;
          owner_id: string;
          requester_done_at: string | null;
          requester_id: string;
          responded_at: string | null;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          answered_at?: string | null;
          book_id: string;
          created_at?: string;
          failed_by?: string | null;
          failed_note?: string | null;
          failed_reason?: string | null;
          gift?: boolean;
          id?: string;
          initiator?: string;
          note?: string | null;
          offered_book_id?: string | null;
          owner_done_at?: string | null;
          owner_id: string;
          requester_done_at?: string | null;
          requester_id: string;
          responded_at?: string | null;
          status?: string;
        };
        Update: {
          answered_at?: string | null;
          book_id?: string;
          created_at?: string;
          failed_by?: string | null;
          failed_note?: string | null;
          failed_reason?: string | null;
          gift?: boolean;
          id?: string;
          initiator?: string;
          note?: string | null;
          offered_book_id?: string | null;
          owner_done_at?: string | null;
          owner_id?: string;
          requester_done_at?: string | null;
          requester_id?: string;
          responded_at?: string | null;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'trade_requests_book_id_fkey';
            columns: ['book_id'];
            isOneToOne: false;
            referencedRelation: 'book_cards';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'trade_requests_book_id_fkey';
            columns: ['book_id'];
            isOneToOne: false;
            referencedRelation: 'book_stats';
            referencedColumns: ['book_id'];
          },
          {
            foreignKeyName: 'trade_requests_book_id_fkey';
            columns: ['book_id'];
            isOneToOne: false;
            referencedRelation: 'books';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'trade_requests_book_id_fkey';
            columns: ['book_id'];
            isOneToOne: false;
            referencedRelation: 'trade_board';
            referencedColumns: ['book_id'];
          },
          {
            foreignKeyName: 'trade_requests_offered_book_id_fkey';
            columns: ['offered_book_id'];
            isOneToOne: false;
            referencedRelation: 'book_cards';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'trade_requests_offered_book_id_fkey';
            columns: ['offered_book_id'];
            isOneToOne: false;
            referencedRelation: 'book_stats';
            referencedColumns: ['book_id'];
          },
          {
            foreignKeyName: 'trade_requests_offered_book_id_fkey';
            columns: ['offered_book_id'];
            isOneToOne: false;
            referencedRelation: 'books';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'trade_requests_offered_book_id_fkey';
            columns: ['offered_book_id'];
            isOneToOne: false;
            referencedRelation: 'trade_board';
            referencedColumns: ['book_id'];
          },
          {
            foreignKeyName: 'trade_requests_owner_id_fkey';
            columns: ['owner_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'trade_requests_owner_id_fkey';
            columns: ['owner_id'];
            isOneToOne: false;
            referencedRelation: 'reader_cards';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'trade_requests_owner_id_fkey';
            columns: ['owner_id'];
            isOneToOne: false;
            referencedRelation: 'trade_cards';
            referencedColumns: ['other_id'];
          },
          {
            foreignKeyName: 'trade_requests_requester_id_fkey';
            columns: ['requester_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'trade_requests_requester_id_fkey';
            columns: ['requester_id'];
            isOneToOne: false;
            referencedRelation: 'reader_cards';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'trade_requests_requester_id_fkey';
            columns: ['requester_id'];
            isOneToOne: false;
            referencedRelation: 'trade_cards';
            referencedColumns: ['other_id'];
          },
        ];
      };
      user_books: {
        Row: {
          available_for_trade: boolean;
          book_id: string;
          condition: string | null;
          created_at: string;
          edition_chosen: boolean;
          status: string;
          story_id: string;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          available_for_trade?: boolean;
          book_id: string;
          condition?: string | null;
          created_at?: string;
          edition_chosen?: boolean;
          status: string;
          story_id: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          available_for_trade?: boolean;
          book_id?: string;
          condition?: string | null;
          created_at?: string;
          edition_chosen?: boolean;
          status?: string;
          story_id?: string;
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
            foreignKeyName: 'user_books_book_id_fkey';
            columns: ['book_id'];
            isOneToOne: false;
            referencedRelation: 'trade_board';
            referencedColumns: ['book_id'];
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
          {
            foreignKeyName: 'user_books_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'trade_cards';
            referencedColumns: ['other_id'];
          },
        ];
      };
    };
    Views: {
      book_cards: {
        Row: {
          authors: string[];
          avg_rating: number | null;
          cover_c1: string | null;
          cover_c2: string | null;
          cover_url: string | null;
          created_at: string;
          drawn: Json | null;
          edition_count: number | null;
          first_year: number | null;
          genres: string[];
          id: string;
          isbn13: string | null;
          language: string | null;
          lead: boolean | null;
          listed: boolean | null;
          owner_count: number | null;
          pages: number | null;
          published_year: number | null;
          publisher: string | null;
          review_count: number | null;
          search_vector: unknown;
          slug: string;
          story_id: string;
          story_owner_count: number | null;
          title: string;
          wishlist_count: number | null;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: 'books_story_id_fkey';
            columns: ['story_id'];
            isOneToOne: false;
            referencedRelation: 'book_cards';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'books_story_id_fkey';
            columns: ['story_id'];
            isOneToOne: false;
            referencedRelation: 'book_stats';
            referencedColumns: ['book_id'];
          },
          {
            foreignKeyName: 'books_story_id_fkey';
            columns: ['story_id'];
            isOneToOne: false;
            referencedRelation: 'books';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'books_story_id_fkey';
            columns: ['story_id'];
            isOneToOne: false;
            referencedRelation: 'trade_board';
            referencedColumns: ['book_id'];
          },
        ];
      };
      book_stats: {
        Row: {
          avg_rating: number | null;
          book_id: string;
          edition_count: number | null;
          for_trade_count: number | null;
          owner_count: number | null;
          review_count: number | null;
          story_for_trade_count: number | null;
          story_owner_count: number | null;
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
          author_key: string | null;
          authors: string[];
          available_for_trade: boolean;
          book_id: string;
          condition: string | null;
          cover_c1: string | null;
          cover_c2: string | null;
          cover_url: string | null;
          created_at: string;
          drawn: Json | null;
          edition_chosen: boolean;
          edition_count: number | null;
          genres: string[];
          pages: number | null;
          published_year: number | null;
          publisher: string | null;
          rating: number | null;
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
            foreignKeyName: 'user_books_book_id_fkey';
            columns: ['book_id'];
            isOneToOne: false;
            referencedRelation: 'trade_board';
            referencedColumns: ['book_id'];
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
          {
            foreignKeyName: 'user_books_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'trade_cards';
            referencedColumns: ['other_id'];
          },
        ];
      };
      shelf_genre_counts: {
        Row: {
          genre: string | null;
          owned_count: number | null;
          trade_count: number | null;
          user_id: string;
          wish_count: number | null;
        };
        ComputedFields: never;
        Relationships: [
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
          {
            foreignKeyName: 'user_books_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'trade_cards';
            referencedColumns: ['other_id'];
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
          trade_count: number | null;
        };
        ComputedFields: never;
        Relationships: [];
      };
      trade_board: {
        Row: {
          authors: string[];
          book_id: string;
          cover_c1: string | null;
          cover_c2: string | null;
          cover_url: string | null;
          drawn: Json | null;
          genres: string[];
          kind: string | null;
          language: string | null;
          pages: number | null;
          published_year: number | null;
          publisher: string | null;
          reader_count: number | null;
          readers: Json | null;
          slug: string;
          story_id: string;
          title: string;
          updated_at: string | null;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: 'books_story_id_fkey';
            columns: ['story_id'];
            isOneToOne: false;
            referencedRelation: 'book_cards';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'books_story_id_fkey';
            columns: ['story_id'];
            isOneToOne: false;
            referencedRelation: 'book_stats';
            referencedColumns: ['book_id'];
          },
          {
            foreignKeyName: 'books_story_id_fkey';
            columns: ['story_id'];
            isOneToOne: false;
            referencedRelation: 'books';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'books_story_id_fkey';
            columns: ['story_id'];
            isOneToOne: false;
            referencedRelation: 'trade_board';
            referencedColumns: ['book_id'];
          },
        ];
      };
      trade_board_counts: {
        Row: {
          book_count: number | null;
          genre: string | null;
          kind: string | null;
        };
        ComputedFields: never;
        Relationships: [];
      };
      trade_cards: {
        Row: {
          answered: boolean | null;
          book_authors: string[];
          book_condition: string | null;
          book_cover_c1: string | null;
          book_cover_c2: string | null;
          book_cover_url: string | null;
          book_drawn: Json | null;
          book_id: string;
          book_kept: boolean | null;
          book_pages: number | null;
          book_publisher: string | null;
          book_slug: string;
          book_title: string;
          book_year: number | null;
          created_at: string;
          direction: string | null;
          failed_by_me: boolean | null;
          failed_note: string | null;
          failed_reason: string | null;
          gift: boolean;
          id: string;
          initiator: string;
          my_done: boolean | null;
          my_role: string | null;
          note: string | null;
          offered_authors: string[] | null;
          offered_book_id: string | null;
          offered_condition: string | null;
          offered_cover_c1: string | null;
          offered_cover_c2: string | null;
          offered_cover_url: string | null;
          offered_drawn: Json | null;
          offered_kept: boolean | null;
          offered_pages: number | null;
          offered_publisher: string | null;
          offered_slug: string | null;
          offered_title: string | null;
          offered_year: number | null;
          other_avatar_url: string | null;
          other_city: string | null;
          other_contact: string | null;
          other_display_name: string;
          other_done: boolean | null;
          other_id: string;
          other_username: string | null;
          responded_at: string | null;
          status: string;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: 'trade_requests_book_id_fkey';
            columns: ['book_id'];
            isOneToOne: false;
            referencedRelation: 'book_cards';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'trade_requests_book_id_fkey';
            columns: ['book_id'];
            isOneToOne: false;
            referencedRelation: 'book_stats';
            referencedColumns: ['book_id'];
          },
          {
            foreignKeyName: 'trade_requests_book_id_fkey';
            columns: ['book_id'];
            isOneToOne: false;
            referencedRelation: 'books';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'trade_requests_book_id_fkey';
            columns: ['book_id'];
            isOneToOne: false;
            referencedRelation: 'trade_board';
            referencedColumns: ['book_id'];
          },
          {
            foreignKeyName: 'trade_requests_offered_book_id_fkey';
            columns: ['offered_book_id'];
            isOneToOne: false;
            referencedRelation: 'book_cards';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'trade_requests_offered_book_id_fkey';
            columns: ['offered_book_id'];
            isOneToOne: false;
            referencedRelation: 'book_stats';
            referencedColumns: ['book_id'];
          },
          {
            foreignKeyName: 'trade_requests_offered_book_id_fkey';
            columns: ['offered_book_id'];
            isOneToOne: false;
            referencedRelation: 'books';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'trade_requests_offered_book_id_fkey';
            columns: ['offered_book_id'];
            isOneToOne: false;
            referencedRelation: 'trade_board';
            referencedColumns: ['book_id'];
          },
        ];
      };
    };
    Functions: {
      add_report: {
        Args: {
          author?: string;
          book?: string;
          kind: string;
          message?: string;
          note: string;
          reader: string;
          reason: string;
          sender: string;
        };
        Returns: undefined;
      };
      book_genres: { Args: Record<PropertyKey, never>; Returns: string[] };
      book_match_key: { Args: { author: string; title: string }; Returns: string };
      can_correct_edition: { Args: { book: string }; Returns: boolean };
      can_message: { Args: { other: string }; Returns: boolean };
      change_edition: { Args: { from_book: string; to_book: string }; Returns: undefined };
      complete_trade: { Args: { trade: string }; Returns: string };
      delete_account: { Args: Record<PropertyKey, never>; Returns: undefined };
      drawn_cover: {
        Args: {
          cover_url: string;
          genres: string[];
          other_cover_shown: boolean;
          other_cover_url: string;
          published_year: number;
          publisher: string;
        };
        Returns: Json;
      };
      friends_books: {
        Args: Record<PropertyKey, never>;
        Returns: {
          added_at: string;
          authors: string[];
          cover_c1: string;
          cover_c2: string;
          cover_url: string;
          drawn: Json;
          id: string;
          title: string;
        }[];
      };
      friends_feed: {
        Args: Record<PropertyKey, never>;
        Returns: {
          at: string;
          authors: string[];
          avatar_url: string;
          book_id: string;
          cover_c1: string;
          cover_c2: string;
          cover_url: string;
          display_name: string;
          drawn: Json;
          kind: string;
          more: number;
          rating: number;
          reader_id: string;
          slug: string;
          title: string;
          username: string;
        }[];
      };
      genre_shelves: {
        Args: { size?: number };
        Returns: {
          authors: string[];
          book_count: number;
          cover_c1: string;
          cover_c2: string;
          cover_url: string;
          drawn: Json;
          genre: string;
          id: string;
          pages: number;
          slug: string;
          title: string;
        }[];
      };
      immutable_unaccent: { Args: { value: string }; Returns: string };
      mark_conversation_read: { Args: { other: string }; Returns: undefined };
      match_books: {
        Args: { items: Json };
        Returns: {
          external_id: string;
          external_source: string;
          id: string;
          isbn13: string;
          match_key: string;
          slug: string;
          story_id: string;
          work_id: string;
        }[];
      };
      may_correct_edition: { Args: { book: string; reader: string }; Returns: boolean };
      my_connections: {
        Args: Record<PropertyKey, never>;
        Returns: {
          avatar_url: string;
          book_count: number;
          city: string;
          display_name: string;
          id: string;
          relation: string;
          shared_count: number;
          since: string;
          username: string;
        }[];
      };
      my_conversations: {
        Args: Record<PropertyKey, never>;
        Returns: {
          avatar_url: string;
          blocked: boolean;
          display_name: string;
          id: string;
          last_at: string;
          last_body: string;
          last_deleted: boolean;
          last_mine: boolean;
          unread_count: number;
          username: string;
        }[];
      };
      notify_reader: { Args: { event: string; payload: Json; reader: string }; Returns: undefined };
      owned_editions: { Args: { story: string }; Returns: number };
      reader_search_text: {
        Args: { city: string; display_name: string; username: string };
        Returns: string;
      };
      recommended_books: {
        Args: Record<PropertyKey, never>;
        Returns: {
          authors: string[];
          avg_rating: number;
          cover_c1: string;
          cover_c2: string;
          cover_url: string;
          drawn: Json;
          genres: string[];
          id: string;
          owner_count: number;
          pages: number;
          recommender_count: number;
          score: number;
          slug: string;
          title: string;
        }[];
      };
      report_mails_sent: { Args: { ids: number[]; what: string }; Returns: undefined };
      shelf_previews: {
        Args: { readers: string[]; size?: number };
        Returns: {
          authors: string[];
          cover_c1: string;
          cover_c2: string;
          cover_url: string;
          drawn: Json;
          id: string;
          pages: number;
          reader_id: string;
          slug: string;
          title: string;
        }[];
      };
      shelf_statuses: {
        Args: { books: string[] };
        Returns: {
          book_id: string;
          edition_id: string;
          status: string;
        }[];
      };
      similar_books: {
        Args: { book: string };
        Returns: {
          authors: string[];
          avg_rating: number;
          cover_c1: string;
          cover_c2: string;
          cover_url: string;
          drawn: Json;
          genres: string[];
          id: string;
          owner_count: number;
          pages: number;
          slug: string;
          title: string;
        }[];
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
      similar_shelves: {
        Args: { readers: string[]; size?: number };
        Returns: {
          authors: string[];
          cover_c1: string;
          cover_c2: string;
          cover_url: string;
          drawn: Json;
          id: string;
          pages: number;
          reader_id: string;
          shared: boolean;
          slug: string;
          title: string;
        }[];
      };
      take_lookup: { Args: { kind: string; reader: string; rules: Json }; Returns: number };
      take_report_mails: {
        Args: Record<PropertyKey, never>;
        Returns: {
          author_email: string;
          author_lang: string;
          book_slug: string;
          book_title: string;
          decision: Database['public']['Enums']['report_decision'];
          explanation: string;
          id: number;
          kind: string;
          mail: string;
          picture: string;
          reason: string;
          reporter_email: string;
          reporter_lang: string;
          sent_at: string;
        }[];
      };
      unread_message_count: { Args: Record<PropertyKey, never>; Returns: number };
      wished_offers: {
        Args: Record<PropertyKey, never>;
        Returns: {
          authors: string[];
          condition: string;
          cover_c1: string;
          cover_c2: string;
          cover_url: string;
          drawn: Json;
          id: string;
          offered_at: string;
          open_initiator: string;
          other_owners: number;
          owner_avatar_url: string;
          owner_city: string;
          owner_display_name: string;
          owner_id: string;
          owner_username: string;
          pages: number;
          slug: string;
          title: string;
        }[];
      };
    };
    Enums: {
      report_decision:
        'keep' | 'remove' | 'remove_picture' | 'remove_about' | 'remove_name' | 'fixed';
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
    Enums: {
      report_decision: ['keep', 'remove', 'remove_picture', 'remove_about', 'remove_name', 'fixed'],
    },
  },
} as const;

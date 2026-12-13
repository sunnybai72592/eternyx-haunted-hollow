import { supabase as supabaseClient } from "@/integrations/supabase/client";

/**
 * Single shared Supabase client.
 * Avoids multiple GoTrueClient instances and auth/session inconsistencies.
 */
export const supabase = supabaseClient;

// Enhanced database types




// Enhanced API functions with error handling and caching
export class SupabaseAPI {
  // Authentication methods
  async signUp(email: string, password: string, metadata?: Record<string, any>) {
    try {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: metadata
        }
      });

      if (error) throw error;

      // Log security event
      await this.logSecurityEvent('login', undefined, {
        email,
        success: true,
        action: 'signup'
      });

      return { data, error: null };
    } catch (error) {
      await this.logSecurityEvent('login', undefined, {
        email,
        success: false,
        action: 'signup',
        error: (error as Error).message
      });
      return { data: null, error };
    }
  }

  async signIn(email: string, password: string) {
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password
      });

      if (error) throw error;

      // Log successful login
      await this.logSecurityEvent('login', data.user?.id, {
        email,
        success: true
      });

      return { data, error: null };
    } catch (error) {
      // Log failed login
      await this.logSecurityEvent('failed_login', undefined, {
        email,
        success: false,
        error: (error as Error).message
      });
      return { data: null, error };
    }
  }

  async signOut() {
    try {
      const { error } = await supabase.auth.signOut();
      if (error) throw error;

      // Log logout
      await this.logSecurityEvent('logout', undefined, {
        success: true
      });

      return { error: null };
    } catch (error) {
      return { error };
    }
  }

  // Contact form submission with enhanced features
  async submitContactForm(formData: {
    name: string;
    email: string;
    message: string;
    company?: string;
    phone?: string;
    subject?: string;
    service_interested?: string;
    budget_range?: string;
    timeline?: string;
  }) {
    try {
      // Public visitors are allowed to INSERT contact submissions, but RLS
      // intentionally limits SELECT to admins. Do not request returned rows here.
      const { error } = await supabase
        .from('contact_submissions')
        .insert([{
          name: formData.name,
          email: formData.email,
          message: formData.message,
          subject: formData.subject || 'General Inquiry',
          company: formData.company,
          phone: formData.phone,
          service_interested: formData.service_interested,
          budget_range: formData.budget_range,
          timeline: formData.timeline,
          status: 'new',
        }]);

      if (error) throw error;

      return { data: null, error: null };
    } catch (error) {
      console.error('Supabase insert error:', error);
      return { data: null, error };
    }
  }

  // Security logging
  //
  // The audit trail is written by the trusted server-side ingestion path.
  // The browser may only name an event type: the user id, the severity and the
  // source address are all derived server side, and client INSERT access to
  // public.security_logs is revoked. Calling a severity here would be ignored.
  async logSecurityEvent(
    eventType: string,
    userId?: string,
    details: Record<string, any> = {},
    severity: 'low' | 'medium' | 'high' | 'critical' = 'low'
  ) {
    try {
      const { error } = await supabaseClient.functions.invoke('security-event-ingest', {
        body: { eventType, details },
      });

      if (error) {
        console.error('Security logging error:', error);
      }
    } catch (error) {
      console.error('Security logging error:', error);
    }
  }
}

// Export singleton instance
export const supabaseAPI = new SupabaseAPI();



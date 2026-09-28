import { NextRequest, NextResponse } from "next/server";

// Contact form API endpoint with Resend email integration
// and Cloudflare Turnstile verification

interface ContactFormData {
  fullName: string;
  company: string;
  email: string;
  phone?: string;
  serviceInterest: string;
  budgetRange?: string;
  message: string;
  turnstileToken: string;
}

// Cloudflare Turnstile verification
async function verifyTurnstile(token: string): Promise<boolean> {
  try {
    const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      signal: AbortSignal.timeout(10_000),
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        secret: process.env.CLOUDFLARE_TURNSTILE_SECRET_KEY,
        response: token,
      }),
    });

    const data = await response.json();
    if (!response.ok || data.success !== true) {
      console.error("Turnstile verification rejected:", { status: response.status, codes: data["error-codes"] });
      return false;
    }
    return true;
  } catch (error) {
    console.error("Turnstile verification error:", error);
    return false;
  }
}

// Resend email sender
async function sendEmailViaResend(data: ContactFormData & { submittedAt: string }): Promise<void> {
  const RESEND_API_KEY = process.env.RESEND_API_KEY;
  const TO_EMAIL = process.env.CONTACT_EMAIL || "info@vat0.lk";
  const FROM_EMAIL = process.env.FROM_EMAIL || "noreply@vat0.lk";

  if (!RESEND_API_KEY) {
    throw new Error("RESEND_API_KEY not configured");
  }

  const serviceLabels: Record<string, string> = {
    "cybersecurity-zero-trust": "Cybersecurity & Zero Trust",
    "devsecops-cloud": "DevSecOps & Cloud Engineering",
    "quality-engineering": "Quality Engineering (QA)",
    "multiple-services": "Multiple Services",
    "general-inquiry": "General Inquiry",
  };

  const budgetLabels: Record<string, string> = {
    "under-10k": "Under $10,000",
    "10k-25k": "$10,000 - $25,000",
    "25k-50k": "$25,000 - $50,000",
    "50k-100k": "$50,000 - $100,000",
    "100k-plus": "$100,000+",
    "discuss": "Prefer to discuss",
  };

  const htmlEntities: Record<string, string> = {
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  };
  const escaped = Object.fromEntries(
    Object.entries(data).map(([key, value]) => [
      key, String(value).replace(/[&<>"']/g, (char) => htmlEntities[char]),
    ])
  );

  const htmlContent = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>New Contact Form Submission - VAT0</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px; }
    .header { background: #000; color: #fff; padding: 30px; text-align: center; border-radius: 8px 8px 0 0; }
    .header h1 { margin: 0; font-size: 24px; }
    .content { background: #f9f9f9; padding: 30px; border-radius: 0 0 8px 8px; }
    .field { margin-bottom: 20px; }
    .field-label { font-weight: 600; color: #000; font-size: 12px; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 5px; }
    .field-value { color: #333; font-size: 16px; }
    .message-box { background: #fff; padding: 15px; border-radius: 6px; border-left: 4px solid #00ff41; margin-top: 10px; }
    .footer { margin-top: 30px; padding-top: 20px; border-top: 1px solid #ddd; font-size: 12px; color: #666; }
    .badge { display: inline-block; background: #00ff41; color: #000; padding: 4px 12px; border-radius: 20px; font-size: 12px; font-weight: 600; }
  </style>
</head>
<body>
  <div class="header">
    <h1>🛡️ VAT0 Security</h1>
    <p style="margin: 10px 0 0 0; opacity: 0.8;">New Contact Form Submission</p>
  </div>
  <div class="content">
    <div style="text-align: center; margin-bottom: 25px;">
      <span class="badge">${serviceLabels[data.serviceInterest] || escaped.serviceInterest}</span>
    </div>
    
    <div class="field">
      <div class="field-label">Full Name</div>
      <div class="field-value">${escaped.fullName}</div>
    </div>
    
    <div class="field">
      <div class="field-label">Company</div>
      <div class="field-value">${escaped.company}</div>
    </div>
    
    <div class="field">
      <div class="field-label">Email</div>
      <div class="field-value"><a href="mailto:${escaped.email}">${escaped.email}</a></div>
    </div>
    
    <div class="field">
      <div class="field-label">Phone</div>
      <div class="field-value">${escaped.phone || "Not provided"}</div>
    </div>
    
    <div class="field">
      <div class="field-label">Budget Range</div>
      <div class="field-value">${data.budgetRange ? budgetLabels[data.budgetRange] || escaped.budgetRange : "Not specified"}</div>
    </div>
    
    <div class="field">
      <div class="field-label">Message</div>
      <div class="message-box">${escaped.message.replace(/\n/g, "<br>")}</div>
    </div>
    
    <div class="footer">
      <p><strong>Submitted:</strong> ${new Date(data.submittedAt).toLocaleString("en-US", { timeZone: "Asia/Colombo" })} (Sri Lanka Time)</p>
      <p style="margin-top: 10px;">This email was sent from the VAT0 website contact form.</p>
    </div>
  </div>
</body>
</html>
  `;

  const textContent = `
NEW CONTACT FORM SUBMISSION - VAT0 SECURITY

Service: ${serviceLabels[data.serviceInterest] || data.serviceInterest}

Name: ${data.fullName}
Company: ${data.company}
Email: ${data.email}
Phone: ${data.phone || "Not provided"}
Budget: ${data.budgetRange ? budgetLabels[data.budgetRange] || data.budgetRange : "Not specified"}

Message:
${data.message}

---
Submitted: ${new Date(data.submittedAt).toLocaleString()}
  `.trim();

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    signal: AbortSignal.timeout(15_000),
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${RESEND_API_KEY}`,
    },
    body: JSON.stringify({
      from: `VAT0 Website <${FROM_EMAIL}>`,
      to: [TO_EMAIL],
      reply_to: data.email,
      subject: `New Inquiry: ${data.fullName} from ${data.company}`,
      html: htmlContent,
      text: textContent,
    }),
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    console.error("Resend API error:", { status: response.status, code: errorData.name });
    throw new Error(`Resend API error: ${response.status}`);
  }
}

export async function POST(request: NextRequest) {
  try {
    let input: unknown;
    try {
      input = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
    }
    if (!input || typeof input !== "object" || Array.isArray(input)) {
      return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
    }
    const fields = input as Record<string, unknown>;
    const limits = { fullName: 200, company: 200, email: 254, phone: 50, serviceInterest: 100, budgetRange: 100, message: 10000, turnstileToken: 2048 };
    const normalized: Record<string, string> = {};
    for (const [field, limit] of Object.entries(limits)) {
      const value = fields[field];
      const optional = field === "phone" || field === "budgetRange";
      if (optional && value === undefined) continue;
      if (typeof value !== "string" || (!optional && !value.trim()) || value.length > limit) {
        return NextResponse.json({ error: `Invalid field: ${field}` }, { status: 400 });
      }
      normalized[field] = value.trim();
    }
    const body = normalized as unknown as ContactFormData;

    // Validate email format
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(body.email)) {
      return NextResponse.json(
        { error: "Invalid email format" },
        { status: 400 }
      );
    }

    // Validate message length
    if (body.message.trim().length < 10) {
      return NextResponse.json(
        { error: "Message must be at least 10 characters" },
        { status: 400 }
      );
    }

    if (!process.env.RESEND_API_KEY?.trim() || !process.env.CLOUDFLARE_TURNSTILE_SECRET_KEY?.trim()) {
      console.error("Contact form configuration missing");
      return NextResponse.json(
        { error: "Contact form is temporarily unavailable. Please email info@vat0.lk." },
        { status: 503 }
      );
    }

    if (!await verifyTurnstile(body.turnstileToken)) {
      return NextResponse.json(
        { error: "Security verification failed. Please complete the new verification and try again." },
        { status: 403 }
      );
    }

    // Prepare submission data
    const submissionData = {
      ...body,
      phone: body.phone || "Not provided",
      budgetRange: body.budgetRange || "Not specified",
      submittedAt: new Date().toISOString(),
    };

    // Send email via Resend
    try {
      await sendEmailViaResend(submissionData);
    } catch (emailError) {
      console.error("Email sending failed:", emailError);
      
      return NextResponse.json(
        { error: "Unable to send your message. Please try again later or email info@vat0.lk." },
        { status: 500 }
      );
    }

    return NextResponse.json(
      { 
        success: true, 
        message: "Form submitted successfully",
        data: { submittedAt: submissionData.submittedAt }
      },
      { status: 200 }
    );

  } catch (error) {
    console.error("Contact form error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

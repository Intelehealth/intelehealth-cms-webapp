export const en = {
  org: 'Intelehealth',
  appTitle: 'Data Principal Rights Request',
  appSubtitle:
    'Use this form to exercise your rights under the Digital Personal Data Protection Act, 2023.',
  required: 'required',

  login: {
    title: 'Verify your email',
    intro: 'Enter your name and official email ID. We will send you a one-time password (OTP).',
    fullName: 'Full Name',
    email: 'Email ID (official email)',
    sendOtp: 'Send OTP',
    sending: 'Sending…',
    otp: 'OTP',
    submit: 'Submit',
    verifying: 'Verifying…',
    resendOtp: 'Resend OTP',
    resendIn: (time: string) => `Resend OTP in ${time}`,
    resendLimit: 'Maximum resends reached. Please start again.',
    changeEmail: 'Change email',
  },

  form: {
    title: 'Request details',
    fullName: 'Full Name',
    identifier: 'Identifier',
    requesterType: 'Type of Requester',
    right: 'Right Requested',
    requestDetailsSection: 'Request Details',
    d1: 'Request Details',
    n1: 'Name of Nominee',
    n2: 'Relationship',
    n3: 'Nominee Contact',
    c1: 'What to correct',
    c2: 'Existing value',
    c3: 'Requested value',
    c4: 'Reason for change',
    requester: 'Requester',
    requesterDetails: 'Requester Details',
    requesterContact: 'Requester Contact',
    select: 'Select',
    submit: 'Submit',
    submitting: 'Submitting…',
    charCount: (count: number, max: number) => `${count}/${max}`,
  },

  loading: 'Loading…',
  lookupsFallback: 'Could not load the latest lists. Showing default values.',
  verifyAgain: 'Verify email again',

  success: {
    title: 'Request submitted',
    another: 'Submit another request',
  },

  dialog: {
    continue: 'Continue',
    cancel: 'Cancel',
  },

  lov: {
    requesterType: {
      PATIENT: 'Patient',
      IH_STAFF: 'IH Staff',
      DONOR: 'Donor',
      PARTNER: 'Partner',
      VENDOR: 'Vendor',
    } as Record<string, string>,
    right: {
      ACCESS_RIGHT: 'Right to Access Information',
      UPDATE_RIGHT: 'Right to Correction/Update',
      ERASURE_RIGHT: 'Right to PD Erasure',
      NOMINATE_RIGHT: 'Right to Nominate',
      GRIEVANCE_REDRESSAL: 'Right to raise Grievance Request',
    } as Record<string, string>,
    requester: {
      SELF: 'Self',
      NOMINEE: 'Nominee',
      HEALTH_WORKER: "Health Worker with DP's consent",
      GUARDIAN: 'Health Worker with Parent/Guardian’s consent',
    } as Record<string, string>,
    relationship: {
      SPOUSE: 'Spouse',
      PARENT: 'Parent',
      CHILD: 'Child',
      SIBLING: 'Sibling',
      OTHER_RELATIVE: 'Other relative',
      OTHER: 'Other (e.g. friend, caregiver)',
    } as Record<string, string>,
  },

  msg: {
    invalidEmail: 'Please enter a valid email ID.',
    otpSent: (email: string, minutes: number) =>
      `An OTP has been sent to ${email}. It is valid for ${minutes} minutes.`,
    wrongOtp: (attemptsLeft: number | null) =>
      attemptsLeft == null
        ? 'The OTP entered is incorrect. Please try again.'
        : `The OTP entered is incorrect. ${attemptsLeft} attempts left.`,
    expiredOtp: 'This OTP has expired. Please tap Resend OTP.',
    tooManyAttempts: 'Too many attempts. Please try again after 30 minutes.',
    validationError: 'Please check the details you entered.',
    captchaFailed: 'Please complete the verification check.',
    sessionExpired: 'Your session has expired. Please verify your email again.',
    sessionEnded: 'Your session has ended. Please start again.',
    otpAlreadyUsed: 'This OTP has already been used. Please request a new one.',
    rateLimited: 'Too many requests. Please try again later.',
    resendTooSoon: (seconds: number) => `Please wait ${seconds} seconds before requesting a new OTP.`,
    maxResends: 'Maximum resends reached. Please start again.',
    emailSendFailed: "We couldn't send the OTP. Please try again after some time.",
    required: 'This field is required.',
    submitSuccess: (id: string) => `Request successfully Submitted. Your Request id is ${id}.`,
    submitError: (error: string) => `${error.replace(/\.+$/, '')}. Please try again after some time.`,
    invalidNomineeContact: 'Please enter a valid 10-digit mobile number or email ID.',
    sameAsExisting: 'Requested value must be different from the existing value.',
    rightChange: 'Changing the right will clear the details you entered. Do you want to continue?',
    invalidName: 'Use letters, spaces, dot, hyphen or apostrophe only.',
    minLength: (n: number) => `Enter at least ${n} characters.`,
    maxLength: (n: number) => `Enter no more than ${n} characters.`,
    detailsTooLong: 'The request details are too long. Please shorten your text.',
    serverUnreachable: 'Unable to reach the server',
    somethingWrong: 'Something went wrong',
  },
};

export type Strings = typeof en;

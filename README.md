# Alcovia — Zero-Touch Student Onboarding & Engagement Engine

<img width="1920" height="1031" alt="image" src="https://github.com/user-attachments/assets/cf656df3-ed88-4131-8e2e-791a3903c0f8" />


## **1. Overview**

Alcovia is a student onboarding and engagement engine designed to automate the journey from trial creation or payment confirmation to parent onboarding, app activation, and student engagement. It provides an admin dashboard to monitor the student pipeline, manage notifications, configure reminders, and customize adaptive questions.


## **2. Tech Stack & Libraries**

- **Frontend:** React, TypeScript, Vite
- **Backend:** Node.js, Express.js, TypeScript
- **Storage:** Lowdb with JSON-file persistence
- **Date & Time:** Luxon for reminder scheduling and timezone handling
- **Development:** npm, REST APIs

Payments and outbound notifications are simulated for demonstration purposes. Notifications are recorded in an outbox rather than sent through live SMS, WhatsApp, or email providers.

## **3. Core Concepts**

<img width="1915" height="1028" alt="image" src="https://github.com/user-attachments/assets/1ddb19c6-a3d4-46b1-95d4-020d4bdd2160" />


- **Automated Onboarding:** Trial creation and payment-webhook entry points initiate the onboarding workflow.
- **Secure Parent Onboarding:** Unique, expiring tokens are used to access the parent form; token hashes are stored.
- **Reminder Engine:** Configurable reminder intervals, quiet hours (8 AM–8 PM IST by default), reminder limits, and CRO escalation.
- **Adaptive Questions:** Answers determine the next question through configurable decision rules, avoiding irrelevant follow-up questions.
- **App Activation:** Completing the parent form triggers app-installation notifications. First login serves as the activation event.
- **Admin Dashboard:** Monitor pipeline stages, notification history, student progress, settings, and adaptive questions.
- **Time Simulation:** A development endpoint allows reminders and quiet-hours behavior to be tested without waiting for real time to pass.

## **4. Major APIs**

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/health` | Check backend health |
| GET | `/api/admin/pipeline` | View student pipeline |
| GET | `/api/admin/notifications` | View notification outbox |
| GET / PATCH | `/api/admin/config` | Read/update configuration |
| POST | `/api/payment/webhook` | Simulate payment-triggered onboarding |
| POST | `/api/admin/trials` | Create a trial student |
| POST | `/api/parent/submit` | Submit parent onboarding form |
| POST | `/api/admin/students/:id/resend` | Resend an onboarding notification |
| POST | `/api/admin/students/:id/pause` | Pause/resume student reminders |
| POST | `/api/dev/tick` | Simulate reminder scheduling |
| GET / PUT | `/api/admin/questions` | Read/update adaptive questions |
| GET | `/api/student/questions` | Fetch the next applicable question |
| POST | `/api/student/answer` | Submit an adaptive-question answer |
| POST | `/api/student/first-login` | Record first student login |

## **5. How to Run**

**Prerequisites:** Node.js and npm.

1. Clone the repository and open the project folder.
2. Install dependencies in both `server` and `client`.
3. Start the backend:

   ```bash
   cd server
   npm install
   npm run dev
   ```

4. In a separate terminal, start the frontend:

   ```bash
   cd client
   npm install
   npm run dev
   ```

5. Open the local frontend URL printed by Vite, usually `http://localhost:5173`.

## **6. End-to-End Demo Workflow**

<img width="3290" height="2132" alt="image" src="https://github.com/user-attachments/assets/d0d7057c-eed8-4543-bea4-f2827c14dd00" />

1. Create a **trial** from the admin dashboard or simulate a payment webhook.
2. Confirm the student appears in the **pipeline** and an onboarding notification is recorded.
3. Open the **parent onboarding link** and submit the required details.
4. Verify the student transitions to **App Activation** and app-installation notifications appear in the outbox.
5. Submit adaptive-question answers and verify that the next question changes according to the selected answers.
6. Use the admin panel to **pause/resume reminders, manually resend notifications, and update configuration or questions.**
7. Use the development time-simulation endpoint to verify **reminder scheduling, quiet hours, and escalation behavior.**



**Limitations:** This is a demonstration MVP. Data is persisted in a local JSON file, and external payment/messaging integrations are mocked. The development time-simulation endpoint is intended for testing, not production use.

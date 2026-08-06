#====================================================================================================
# START - Testing Protocol - DO NOT EDIT OR REMOVE THIS SECTION
#====================================================================================================

# THIS SECTION CONTAINS CRITICAL TESTING INSTRUCTIONS FOR BOTH AGENTS
# BOTH MAIN_AGENT AND TESTING_AGENT MUST PRESERVE THIS ENTIRE BLOCK

# Communication Protocol:
# If the `testing_agent` is available, main agent should delegate all testing tasks to it.
#
# You have access to a file called `test_result.md`. This file contains the complete testing state
# and history, and is the primary means of communication between main and the testing agent.
#
# Main and testing agents must follow this exact format to maintain testing data. 
# The testing data must be entered in yaml format Below is the data structure:
# 
## user_problem_statement: {problem_statement}
## backend:
##   - task: "Task name"
##     implemented: true
##     working: true  # or false or "NA"
##     file: "file_path.py"
##     stuck_count: 0
##     priority: "high"  # or "medium" or "low"
##     needs_retesting: false
##     status_history:
##         -working: true  # or false or "NA"
##         -agent: "main"  # or "testing" or "user"
##         -comment: "Detailed comment about status"
##
## frontend:
##   - task: "Task name"
##     implemented: true
##     working: true  # or false or "NA"
##     file: "file_path.js"
##     stuck_count: 0
##     priority: "high"  # or "medium" or "low"
##     needs_retesting: false
##     status_history:
##         -working: true  # or false or "NA"
##         -agent: "main"  # or "testing" or "user"
##         -comment: "Detailed comment about status"
##
## metadata:
##   created_by: "main_agent"
##   version: "1.0"
##   test_sequence: 0
##   run_ui: false
##
## test_plan:
##   current_focus:
##     - "Task name 1"
##     - "Task name 2"
##   stuck_tasks:
##     - "Task name with persistent issues"
##   test_all: false
##   test_priority: "high_first"  # or "sequential" or "stuck_first"
##
## agent_communication:
##     -agent: "main"  # or "testing" or "user"
##     -message: "Communication message between agents"

# Protocol Guidelines for Main agent
#
# 1. Update Test Result File Before Testing:
#    - Main agent must always update the `test_result.md` file before calling the testing agent
#    - Add implementation details to the status_history
#    - Set `needs_retesting` to true for tasks that need testing
#    - Update the `test_plan` section to guide testing priorities
#    - Add a message to `agent_communication` explaining what you've done
#
# 2. Incorporate User Feedback:
#    - When a user provides feedback that something is or isn't working, add this information to the relevant task's status_history
#    - Update the working status based on user feedback
#    - If a user reports an issue with a task that was marked as working, increment the stuck_count
#    - Whenever user reports issue in the app, if we have testing agent and task_result.md file so find the appropriate task for that and append in status_history of that task to contain the user concern and problem as well 
#
# 3. Track Stuck Tasks:
#    - Monitor which tasks have high stuck_count values or where you are fixing same issue again and again, analyze that when you read task_result.md
#    - For persistent issues, use websearch tool to find solutions
#    - Pay special attention to tasks in the stuck_tasks list
#    - When you fix an issue with a stuck task, don't reset the stuck_count until the testing agent confirms it's working
#
# 4. Provide Context to Testing Agent:
#    - When calling the testing agent, provide clear instructions about:
#      - Which tasks need testing (reference the test_plan)
#      - Any authentication details or configuration needed
#      - Specific test scenarios to focus on
#      - Any known issues or edge cases to verify
#
# 5. Call the testing agent with specific instructions referring to test_result.md
#
# IMPORTANT: Main agent must ALWAYS update test_result.md BEFORE calling the testing agent, as it relies on this file to understand what to test next.

#====================================================================================================
# END - Testing Protocol - DO NOT EDIT OR REMOVE THIS SECTION
#====================================================================================================



#====================================================================================================
# Testing Data - Main Agent and testing sub agent both should log testing data below this section
#====================================================================================================

user_problem_statement: |
  Add real-time-ish group chat (polling) inside every community trip so participants can talk,
  and add an AI helper on the community trip creation page that generates title, description, and
  daily highlights for the organizer (they can apply the suggestion or refine).

backend:
  - task: "Community group chat endpoints (post/list messages)"
    implemented: true
    working: "NA"
    file: "/app/backend/server.py"
    stuck_count: 0
    priority: "high"
    needs_retesting: true
    status_history:
        - working: "NA"
          agent: "main"
          comment: |
            Added `POST /api/community/trips/{trip_id}/messages` and
            `GET /api/community/trips/{trip_id}/messages?since=<iso>` gated by
            `_require_participant(trip_id, user_id)`. Messages stored in `community_messages`.
            Curl verified locally: post + list both return 200 for a participant.

  - task: "Community AI itinerary assistant"
    implemented: true
    working: "NA"
    file: "/app/backend/server.py"
    stuck_count: 0
    priority: "high"
    needs_retesting: true
    status_history:
        - working: "NA"
          agent: "main"
          comment: |
            Added `POST /api/community/assist-itinerary` using Emergent LLM key + Gemini
            (gemini-3-flash-preview). Returns `{title_suggestion, description, highlights[]}`.
            Multilingual (en/it/es/fr/de) via `language` field. Verified with curl (IT & EN).

frontend:
  - task: "Community detail: chat UI with polling"
    implemented: true
    working: "NA"
    file: "/app/frontend/app/community/[id].tsx"
    stuck_count: 0
    priority: "high"
    needs_retesting: true
    status_history:
        - working: "NA"
          agent: "main"
          comment: |
            Rewrote community detail. When user is a participant: shows GROUP CHAT with LIVE dot,
            polls new messages every 4s using `since` timestamp, sticky composer at bottom with
            send button and inline "Leave trip" link. When not a participant: locked panel with
            call-to-action to join.
            Screenshot verified chat renders and seed message shows correctly.

  - task: "Community new: AI itinerary helper card"
    implemented: true
    working: "NA"
    file: "/app/frontend/app/community/new.tsx"
    stuck_count: 0
    priority: "high"
    needs_retesting: true
    status_history:
        - working: "NA"
          agent: "main"
          comment: |
            Added sage-green AI helper card between "vibe" and "description". Takes optional hint,
            generates title/description/highlights via /api/community/assist-itinerary. Provides
            "Use this" per block and "Use everything" (populates title + description with bulleted
            highlights). Playwright verified end-to-end (Generate → suggestion → apply-all).

  - task: "i18n keys (IT/EN/ES/FR/DE) for community chat + AI"
    implemented: true
    working: "NA"
    file: "/app/frontend/src/i18n/index.tsx"
    stuck_count: 0
    priority: "medium"
    needs_retesting: false
    status_history:
        - working: "NA"
          agent: "main"
          comment: |
            Added `community.chat.*` and `community.ai.*` keys for all 5 languages.
            Fallback to English handled by t() function.

  - task: "API client: chat + AI-assist helpers"
    implemented: true
    working: "NA"
    file: "/app/frontend/src/api/client.ts"
    stuck_count: 0
    priority: "medium"
    needs_retesting: true
    status_history:
        - working: "NA"
          agent: "main"
          comment: |
            Added listCommunityMessages(id, since?), postCommunityMessage(id, content),
            communityAssistItinerary({destination,start_date,end_date,vibe?,hint?,language?}).

metadata:
  created_by: "main_agent"
  version: "1.1"
  test_sequence: 4
  run_ui: false

test_plan:
  current_focus:
    - "Community group chat endpoints (post/list messages)"
    - "Community AI itinerary assistant"
    - "Community detail: chat UI with polling"
    - "Community new: AI itinerary helper card"
  stuck_tasks: []
  test_all: false
  test_priority: "high_first"

agent_communication:
    - agent: "main"
      message: |
        Delivered the two remaining community features:
        1) Chat inside each organized trip (participants-only, polling every 4s).
        2) AI helper on the trip creation screen that drafts title + description + daily highlights
           in the current UI language (IT/EN/ES/FR/DE), with per-field "Use this" and one-tap
           "Use everything".
        Backend endpoints exercised manually via curl (post/list/assist) and frontend flow validated
        with Playwright screenshots. Please run targeted tests on:
          - Access control: non-participants receive 403 on chat endpoints
          - `since` query parameter behavior on list-messages
          - assist-itinerary returns non-empty title/description/highlights and Italian output
            when `language: "it"`
          - Frontend: sending a message updates the transcript immediately and via poll
          - Frontend: "Use everything" populates title + description fields

# 🌾 Smart Agri Track

A responsive web application that simulates an AI-driven agricultural assistant, helping users navigate farming decisions through a conversational, form-based interface.

**[Live Demo](https://drive.google.com/file/d/1OPHp2LHIvogPkWMWXvaHEVzuxxc3x4XG/view) · [GitHub Repo](https://github.com/Sarithatammineni/Smart-Agri-Track)**

<!-- Add a screenshot or GIF of the app here -->
<!-- ![App Screenshot](./screenshots/chatbot-interface.png) -->

## Overview

Smart Agri Track explores how conversational interfaces can make agricultural guidance more approachable. Users interact with a chatbot-style interface that simulates AI-driven recommendations, guided by dynamic forms that adapt based on their inputs (crop type, farming conditions, etc.).


## Features

- 💬 **Chatbot-Style Interface** — Conversational UI that guides users through agricultural queries
- 📝 **Dynamic Form Handling** — Forms adapt in real time based on user input
- 🔀 **Conditional Rendering** — Different guidance paths depending on crop/farming scenario
- 📱 **Fully Responsive** — Works across desktop and mobile viewports

## Tech Stack

- HTML5
- CSS3
- Vanilla JavaScript

## Architecture

```
Smart-Agri-Track/
├── index.html

```


## Getting Started

### Prerequisites
- A modern web browser
- (Optional) A local server tool like `Live Server` (VS Code extension) for best results

### Installation

1. Clone the repo:
```bash
git clone <repo-url>
```

2. Open `index.html` in your browser, or serve it locally:
```bash
npx live-server
```

## What I Learned

- Building conditional, multi-path form logic in vanilla JavaScript without a framework
- Designing a chatbot-style UI/UX flow using only HTML/CSS/JS
- Structuring frontend code to simulate dynamic, "intelligent" behavior through rule-based logic

## Future Improvements

- Integrate a real LLM API (e.g., OpenAI, Gemini) to replace simulated responses with genuine AI-generated recommendations
- Add a backend to store user queries and farming data
- Expand crop/condition coverage with a structured knowledge base

## License

MIT

# 🚀 Avinav Gupta - Interactive Portfolio

> A modern, interactive portfolio website featuring a custom terminal emulator, a live 3D globe, and a real-time WebGL planet-ending collision (type `destroy`).

[![Live Demo](https://img.shields.io/badge/Live-Demo-brightgreen)](https://avinrique.github.io/portfolio/)
[![License](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![GitHub Stars](https://img.shields.io/github/stars/avinrique/portfolio)](https://github.com/avinrique/portfolio)

## 🌟 Overview

An immersive, terminal-driven portfolio showcasing my journey as a full-stack developer, AI specialist, and automation enthusiast. Built with vanilla JavaScript and featuring a custom terminal emulator with 40+ interactive commands.

### ✨ Key Highlights
- 🖥️ **Custom Terminal Emulator** - Fully functional terminal with command history and autocomplete
- 📸 **Camera Integration** - Take and manage photos directly through terminal commands
- 🌤️ **Real-time Weather** - Live weather data integration
- 🔧 **System Information** - Comprehensive device and browser diagnostics
- 📱 **Responsive Design** - Seamless experience across all devices
- 🎨 **Editorial design** - Warm black, bone text and an amber accent
- 🌗 **Live Earth and Moon** - At their real positions, to about a hundredth of a degree; type `lunar` for the month ahead
- ☄️ **`destroy`** - A film-style asteroid impact rendered live in WebGL2, with a text fallback

## 🚀 Features

### 💻 Terminal Commands
<details>
<summary>Core Commands (7)</summary>

- `help` - Display all available commands
- `clear` - Clear terminal output
- `echo [text]` - Echo text to output
- `cat [filename]` - Display file contents
- `ls` - List available files
- `exit` - Close terminal
- `version` - Show terminal version
</details>

<details>
<summary>Portfolio Commands (5)</summary>

- `about` - Display about information
- `skills` - Show technical skills
- `experience` - Work and project experience
- `contact` - Contact information
- `resume` - Download resume
</details>

<details>
<summary>Project Commands (5)</summary>

- `projects` - List all projects
- `project [name]` - Detailed project information
- `github` - Open GitHub profile
- `demo [name]` - Open project demo
- `code [name]` - Open project repository
</details>

<details>
<summary>Camera Commands (7)</summary>

- `takepic` - Take photo with front camera
- `takepic_rear` - Take photo with rear camera
- `showpics` - Display all stored images
- `showpic [id]` - Show specific image
- `delpic [id]` - Delete specific image
- `clearpics` - Clear all images
- `camera_info` - Camera device information
</details>

<details>
<summary>System Commands (4)</summary>

- `sysinfo` - Comprehensive system information
- `device` - Device specifications
- `time` - Current time
- `date` - Current date
</details>

<details>
<summary>Utility Commands (3)</summary>

- `weather [city]` - Weather information
- `sum [numbers]` - Calculate sum
- `hello` - Greeting message
</details>

### 🎨 Design Features
- **Custom Animations** - Smooth transitions and loading sequences
- **Responsive Layout** - Mobile-first design approach
- **Interactive Elements** - Hover effects and micro-interactions
- **Custom Cursor** - Enhanced desktop experience
- **Dark Theme** - Eye-friendly color scheme

### 📱 Mobile Features
- **Touch-Friendly Terminal** - Optimized for mobile interaction
- **Responsive Commands** - Adaptive command output for small screens
- **Mobile Camera Access** - Native camera integration
- **Gesture Support** - Touch gestures for navigation

## 🛠️ Technologies Used

### Frontend
- **HTML5** - Semantic markup and structure
- **CSS3** - Advanced styling with modern features
  - CSS Grid & Flexbox
  - Custom Properties (CSS Variables)
  - Keyframe Animations
- **Vanilla JavaScript** - No frameworks, pure JS implementation
  - ES6+ Features
  - Async/Await
  - Web APIs Integration

### APIs & Services
- **Camera API** - Media device access
- **Geolocation API** - Location services
- **Weather API** - OpenWeatherMap integration
- **Battery API** - Device battery information
- **Device Orientation API** - Mobile orientation detection

### Tools & Libraries
- **Font Awesome** - Icon library
- **Three.js** - Hero globe and the `destroy` film
- **Google Fonts** - Instrument Serif, IBM Plex Sans, IBM Plex Mono

## 📦 Installation

### Quick Start
1. **Clone the repository**
   ```bash
   git clone https://github.com/avinrique/portfolio.git
   cd portfolio

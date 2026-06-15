---
theme: default
title: "sensity.ai interview slides"
author: Fabian Poels
highlighter: shiki
colorSchema: dark
aspectRatio: 16/9
drawings:
  persist: false
transition: slide-left
mdc: true
---

# Part 1: Project presentation

---

## High level overview

<br />
<div style="display: flex; align-items: center; justify-content: center; gap: 16px;">
  <img src="./images/drill.jpg" style="height: 150px;" />
  <span style="font-size: 2rem;">→</span>
  <img src="./images/drill_scanner.jpg" style="height: 150px;" />
  <span style="font-size: 2rem;">→</span>
  <img src="./images/gpus.jpg" style="height: 150px;" />
  <span style="font-size: 2rem;">→</span>
  <img src="./images/3dmodel.png" style="height: 150px;" />
</div>

---

## Legacy system architecture

```mermaid {scale: 0.7}
architecture-beta
    group on-premise(mdi:office-building)[On Premise]


    service nas(disk)[NAS] in on-premise
    service main_controller(server)[Main controller] in on-premise
    service scanner(mdi:desktop-windows)[Scanner] in on-premise
    service workstation(server)[Workstation controller] in on-premise

    service cloud_storage(cloud)[AWS S3]

    scanner:R --> L:nas
    main_controller:T <--> B:nas
    main_controller:R --> L:workstation
    workstation:T <--> R:nas
    main_controller:B --> T:cloud_storage


```

<!--
Technical background of components
Problem: disk load <br />
Customer requirement: webhooks <br />
-->

---

## Updated system architecture

```mermaid {scale: 0.7}
architecture-beta
    group on-premise(mdi:office-building)[On Premise]


    service nas(disk)[NAS] in on-premise
    service main_controller(server)[Main controller] in on-premise
    service scanner(mdi:desktop-windows)[Scanner] in on-premise
    service workstation(server)[Workstation controller] in on-premise

    service cloud_api(cloud)[Client API]
    service cloud_storage(cloud)[AWS S3]

    scanner:R --> L:nas
    scanner:B --> L:main_controller
    main_controller:T <--> B:nas
    main_controller:R <--> L:workstation
    workstation:T <--> R:nas
    main_controller:B --> T:cloud_storage
    main_controller:B --> T:cloud_api


```

<!--
Role: individual / team responsibilities<br />
Solution: event-based system using RabbitMQ<br />
Clear classification of internal events<br />
Configurable webhook system tied to events<br /><br />
Key descisions: exisiting MQ solution or custom built, interface for other system components (native RabbitMQ vs abstraction layer), data model for events<br />
Tradeoffs: MQ harder to monitor/debug than filesystem/database<br />
Hardest challenge: e2e testing
Outcome
Differently?
-->

---

# Part 2: Design proposal

---

##

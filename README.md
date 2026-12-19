# SMART · v1

**Mesa central de coordinación para proyectos de construcción.**
Proyecto presentado en HACK 2026 · Cámara Chilena de la Construcción.

SMART revisa cada cambio entre especialidades, detecta choques e incumplimientos de la norma chilena antes de construir y ordena la aprobación de cada cambio. Funciona sin obligar al equipo a usar un mismo software BIM.

---

## Base del proyecto — documentada por Rodrigo Tobar

- **Entorno y estructura:** React, Vite, TypeScript y Tailwind, con la estructura inicial de la página, sus estilos base y el logo.
- **Servidor de comunicaciones:** servidor Express con su lógica y sus tests.
- **Modelo de datos del dominio:** proyectos, especialidades, escenarios y auditorías.
- **Paleta de colores** de la aplicación y **datos de ejemplo**, para que la plataforma funcione sin depender de fuentes externas.
- **Autenticación de prueba** con sus tests.
- **Motores de cálculo internos**, todos con sus tests:
  - un motor determinista que evalúa los escenarios de coordinación;
  - un radar en vivo que sigue el estado de las especialidades;
  - la gobernanza BIM y un hub empresarial;
  - un motor que lee y audita planos DXF.
- **Servicios:** tipos de proveedores, cliente de la API, un motor simulado para funcionar sin backend real y el servicio principal de SmartCota.
- **Login y navegación:** pantalla y modal de inicio de sesión, panel de conexión y cabecera de navegación.
- **App integrada:** `App.tsx` conecta el login, la cabecera y las vistas en desarrollo.

Con esta base, la app tiene inicio de sesión y una cabecera para navegar entre las vistas. Los motores trabajan por dentro y la mayoría de las vistas todavía están en desarrollo.

---

## Novedades de la v1

### RAG normativo — Max Cantero
- Terminó de subir los PDF de la normativa al **RAG**.

### Agentes de costo, estructura y climatización — Max Cantero
- Se subió la documentación que da contexto a los agentes de **costo**, **estructura** y **climatización**.
- Con este material, cada agente revisa los cambios usando la información de su especialidad.

### Página de analítica — Cristóbal Walters
- Avance en la **página de analítica** del proyecto.

### Página comercial — Claudio Tapia
- Avance en la **página comercial** de SMART (`smart.html`):
  - Portada orientada al negocio: *"Corrige el error en el plano, no en la obra."*
  - Secciones de problema, solución y un ejemplo interactivo sobre el plano (planta y corte, antes y después).
  - Cierre con el equipo, sus perfiles de LinkedIn y la participación en HACK 2026.
  - Logo SMART vectorizado en SVG con sus colores originales.
  - Empaquetada en **Docker** con nginx.

---


## Equipo

| Integrante | Rol | LinkedIn |
|---|---|---|
| Rodrigo Tobar | Arquitecto IA | [luisrodrigotobar](https://www.linkedin.com/in/luisrodrigotobar/) |
| Max Cantero | Desarrollador IA | [max-cantero](https://www.linkedin.com/in/max-cantero/) |
| Claudia Pinto | Arquitecta | [cz-claudiazuniga](https://www.linkedin.com/in/cz-claudiazuniga/) |
| Cristóbal Walters | Data scientist | [cristobal-walters](https://www.linkedin.com/in/cristobal-walters/) |
| Claudio Tapia | Desarrollador IA | [claudio-tapia-c](https://www.linkedin.com/in/claudio-tapia-c/) |
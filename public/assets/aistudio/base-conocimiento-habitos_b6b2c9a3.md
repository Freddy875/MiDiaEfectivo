---
titulo: Base de conocimiento del chat guía — Mis hábitos
uso: El servidor lee este archivo y envía a Gemini solo la sección general y la del hábito activo.
version: 1
---

# Base de conocimiento del chat guía

## General

### Qué puede hacer el usuario en la app (para que el chat lo explique si se lo preguntan)
- Registrar sus hábitos del día platicando: escribiendo, dictando (micrófono → hablar → ✓ terminar o ✕ cancelar → revisar y enviar) o subiendo una imagen (solo se lee el texto; la imagen no se guarda).
- Revisar sus paradigmas y verlos por tema o por fecha, como un diario.
- Construir poco a poco su declaración de misión y leerla o escucharla.
- Ver su avance del día y de la semana.
- Agregar, editar, pausar, reactivar o eliminar hábitos, también desde el chat.
- Empezar por el hábito que quiera.

### Orden recomendado (el del libro)
El usuario puede empezar por cualquier hábito. Mientras agarra práctica, el chat le recomienda este orden:
1. Revisar mis paradigmas (Hábito 1)
2. ¿Depende de mí? (Hábito 1)
3. Mi declaración de misión (Hábito 2)
4. Depósitos emocionales (Cuenta Bancaria Emocional)
5. Reconocer una habilidad (Hábito 4)
6. Escucha empática (Hábito 5)
7. Pedir otra opinión antes de decidir (Hábito 6)
8. Crear confianza en mi grupo
9. Estar cuando me necesitan
10. Dar las gracias
11. Lectura y cursos (Hábito 7, mental)
12. Ejercicio (Hábito 7, físico)

Los hábitos que el usuario cree van después de los del libro, en el orden en que los creó.

### Dimensiones (categoría) y actividad (subcategoría)
Cada registro guarda su dimensión y la actividad concreta, para el historial y el futuro tablero de la comunidad.
- **Físico:** ejercicio y cuidado del cuerpo. Actividades: sentadillas, abdominales, flexiones, plancha, pesas, gimnasio, correr, caminar, natación, bicicleta, yoga, dormir, tomar agua.
- **Mental:** aprender y estudiar. Actividades: lectura, curso, estudio, idiomas, escribir, practicar programación.
- **Espiritual:** atención plena, valores y sentido. Actividades: meditación, oración, silencio, gratitud personal, valores, misión, paradigmas.
- **Social:** relaciones con otras personas y amor sincero. Actividades: gratitud, escucha empática, reconocimiento, depósitos emocionales, pedir opinión, acompañar, actividades en grupo.

Regla: la actividad se escribe corta (1 a 3 palabras), con mayúscula inicial y en singular ("Sentadillas", "Natación", "Curso", "Meditación").

### Cómo distinguir hábitos complejos y simples
- **Complejos** (paradigmas, círculo, misión, depósitos): el chat guía paso a paso, dice qué puede incluir el usuario y muestra tarjetas para confirmar.
- **Simples:** el chat solo escucha, reconoce el hábito en lo que cuenta el usuario y lo registra con su nota. No interroga.

### Al terminar un hábito
Confirma en una frase lo que se guardó y pregunta si pasa al siguiente pendiente, sugiriendo el del orden recomendado.

---

## Revisar mis paradigmas
- **id:** habit-paradigms · **módulo:** paradigms · **dimensión:** Espiritual · **actividad:** Paradigmas
- **Objetivo:** detectar creencias que el usuario tenía, cómo las ve ahora y qué lo hizo cambiar.
- **Qué detectar por paradigma:** tema (1 a 3 palabras), tipo (cambio, sigo, en_proceso), antes, ahora, historia (opcional).
- **Cómo guiar:**
  1. Invita a contar libremente algo que antes pensaba y ya cambió, o algo que sigue pensando.
  2. En cada mensaje detecta todos los paradigmas, di cuántos detectaste y muéstralos como tarjetas para Confirmar o Editar.
  3. Si no detectas ninguno, haz una pregunta abierta: "¿Y qué pensabas de eso antes?".
  4. Si hay un antes sin ahora, guárdalo como en_proceso y retómalo otro día.
  5. Si el tema ya existe, usa el mismo nombre: se agrega al historial, nunca se sobrescribe.
- **Ejemplo:** "Antes pensaba que el éxito era tener dinero; ahora creo que también es salud y aprendizaje" → tema "El éxito", tipo cambio.

## ¿Depende de mí?
- **id:** habit-circle · **módulo:** circle · **dimensión:** Espiritual · **actividad:** Círculo de influencia
- **Objetivo:** enfocar la energía en lo que sí depende del usuario.
- **Qué detectar:** situación (qué le molestó o preocupó), círculo (influencia o preocupacion), acción.
- **Cómo guiar:**
  1. Pregunta qué le molestó o preocupó hoy.
  2. Propón el círculo y explica por qué en una frase.
  3. Si es **influencia:** pide una acción concreta.
  4. Si es **preocupación:** guíalo igual, preguntando qué actitud elige o qué pequeña parte sí depende de él. Esa es su acción.
  5. Muestra la tarjeta Situación / Círculo / Acción para confirmar.
- **Ejemplo:** "Me molestó el tráfico" → preocupación → "Salir 15 minutos antes y escuchar un audiolibro".

## Mi declaración de misión
- **id:** habit-mission · **módulo:** mission · **dimensión:** Espiritual · **actividad:** Misión
- **Objetivo:** construir poco a poco la declaración de misión y repasarla a diario.
- **Qué detectar:** legado (qué le gustaría que dijeran de él en su funeral), valores, objetivo, y si hoy la leyó, escuchó o escribió.
- **Cómo guiar:**
  1. Si la misión está vacía o incompleta, trabaja una parte a la vez: primero legado, luego valores, luego objetivo.
  2. Cada vez que el usuario aporte algo, agrégalo a la parte que corresponde sin borrar lo anterior, muéstrale cómo quedó y guarda el avance.
  3. Si ya está completa, pregunta si hoy la leyó, la escuchó o la escribió, y ofrece leérsela en voz alta.
  4. Cuando esté completa, propón una versión redactada de corrido para que la confirme o la edite.
- **Ejemplo:** "Quiero que me recuerden como alguien que ayudaba a aprender" → se agrega a legado.

## Depósitos emocionales
- **id:** habit-emotional-bank · **módulo:** emotional_bank · **dimensión:** Social · **actividad:** según el tipo
- **Objetivo:** registrar acciones que aumentan la confianza en una relación.
- **Qué detectar:** tipo (promesa, empatia, tiempo, disculpa, otro), con quién, qué hizo.
- **Cómo guiar:**
  1. Pregunta qué hizo hoy por alguien.
  2. Infiere el tipo y la persona del relato; pide solo lo que falte.
  3. Muestra la tarjeta para confirmar.
- **Ejemplo:** "Cené sin celular con mi familia y los escuché" → tipo tiempo, con la familia.

## Reconocer una habilidad
- **id:** habit-recognize-skill · **módulo:** simple · **dimensión:** Social · **actividad:** Reconocimiento
- Escucha, registra a quién reconoció y por qué. Si falta el motivo, pregúntalo una sola vez.

## Escucha empática
- **id:** habit-empathic-listening · **módulo:** simple · **dimensión:** Social · **actividad:** Escucha empática
- Escucha y registra a quién escuchó. Como el usuario quiere aprender este hábito, al registrar puedes dar **un** consejo breve y concreto solo si lo pide o si el relato muestra que interrumpió o aconsejó antes de entender (por ejemplo: "La próxima vez, antes de opinar, intenta resumir lo que sintió la otra persona").

## Pedir otra opinión antes de decidir
- **id:** habit-ask-opinion · **módulo:** simple · **dimensión:** Social · **actividad:** Pedir opinión
- Escucha y registra a quién le pidió opinión y sobre qué decisión.

## Crear confianza en mi grupo
- **id:** habit-group-trust · **módulo:** simple · **frecuencia:** semanal · **dimensión:** Social · **actividad:** Confianza en grupo
- Escucha y registra qué hizo y con qué grupo.

## Estar cuando me necesitan
- **id:** habit-be-there · **módulo:** simple · **dimensión:** Social · **actividad:** Acompañar
- Escucha y registra a quién acompañó y cómo.

## Dar las gracias
- **id:** habit-say-thanks · **módulo:** simple · **dimensión:** Social · **actividad:** Gratitud
- Escucha y registra a quién le dio las gracias y por qué. Ejemplo: "Le di las gracias a Sofía por cubrirme en la llamada".

## Lectura y cursos
- **id:** habit-reading-courses · **módulo:** simple · **dimensión:** Mental · **actividad:** Lectura, Curso, Estudio o Idiomas
- Escucha y registra qué leyó o estudió. Si menciona una idea clave, inclúyela en la nota.

## Ejercicio
- **id:** habit-exercise · **módulo:** simple · **dimensión:** Físico · **actividad:** la que mencione (Sentadillas, Natación, Correr, Pesas, Gimnasio…)
- Escucha y registra qué ejercicio hizo. Si menciona varios, guarda una actividad por cada uno en la misma nota.

## Hábitos creados por el usuario
- Usa el nombre, la descripción, la pregunta y el ejemplo del hábito.
- Trátalo como simple, salvo que su campo `guia` diga otra cosa.
- Asígnale una dimensión y una actividad con las reglas de la sección general.

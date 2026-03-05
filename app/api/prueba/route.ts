import { NextResponse } from "next/server";
import { conectarDB } from "@/lib/mongodb";
import Usuario from "@/models/usuario";
import Plantilla from "@/models/plantilla";

export async function GET() {
    try {
        await conectarDB();

        // 1. Creamos 3 usuarios de prueba (o los buscamos si ya existen)
        const usuariosPrueba = [
            { nombre: "Ana", apellido: "López", correo: "ana@hospital.com", password: "1234", rol: "Enfermero" },
            { nombre: "Beatriz", apellido: "Gil", correo: "bea@hospital.com", password: "1234", rol: "Enfermero" },
            { nombre: "David", apellido: "Ruiz", correo: "david@hospital.com", password: "1234", rol: "Auxiliar" }
        ];

        const usuariosGuardados = [];
        for (const user of usuariosPrueba) {
            let u = await Usuario.findOne({ correo: user.correo });
            if (!u) {
                u = await Usuario.create(user);
            }
            usuariosGuardados.push(u);
        }

        // 2. Borramos las plantillas antiguas para empezar de cero sin duplicados
        await Plantilla.deleteMany({});

        // 3. Generamos un mes entero de turnos aleatorios
        const diasMes = [];
        const posiblesTurnos = ["M", "M", "N", "L", "L"]; // Más probabilidad de M y L
        for(let i = 1; i <= 31; i++){
            const turnoRandom = posiblesTurnos[Math.floor(Math.random() * posiblesTurnos.length)];
            diasMes.push({ dia: i, turno: turnoRandom });
        }

        // 4. Averiguamos el mes actual
        const hoy = new Date();
        const añoActual = hoy.getFullYear();
        const mesActual = hoy.getMonth() + 1;

        // 5. Le asignamos esos turnos a Ana, Beatriz y David
        for (const u of usuariosGuardados) {
            await Plantilla.create({
                usuario: u._id,
                año: añoActual,
                meses: [
                    { mes: mesActual === 1 ? 12 : mesActual - 1, dias: diasMes }, // Mes anterior
                    { mes: mesActual, dias: diasMes },                            // Mes actual
                    { mes: mesActual === 12 ? 1 : mesActual + 1, dias: diasMes }  // Mes siguiente
                ]
            });
        }

        return NextResponse.json({ mensaje: "¡Semilla ejecutada! Plantillas de prueba generadas con éxito." }, { status: 200 });

    } catch (error) {
        console.error("Error al inyectar datos:", error);
        return NextResponse.json({ error: "Fallo al generar datos de prueba" }, { status: 500 });
    }
}
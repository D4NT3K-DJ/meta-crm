import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Seeding database...');

  const passwordHash = await bcrypt.hash('password123', 12);

  // Create default organization for White-label multi-tenancy & AI
  let defaultOrg = await prisma.organization.findFirst({
    include: { aiConfig: true },
  });

  if (!defaultOrg) {
    defaultOrg = await prisma.organization.create({
      data: {
        name: 'Meta CRM Pro',
        primaryColor: '#000000',
        aiConfig: {
          create: {
            aiProvider: 'GEMINI',
            systemPrompt: 'Eres un asistente ejecutivo de ventas y soporte de atención al cliente de alto nivel.',
            isActive: true,
          },
        },
      },
      include: { aiConfig: true },
    });
  }

  // Create users
  const admin = await prisma.user.upsert({
    where: { email: 'admin@crm.local' },
    update: {},
    create: {
      email: 'admin@crm.local',
      passwordHash,
      name: 'Admin User',
      role: 'ADMIN',
      organizationId: defaultOrg.id,
    },
  });

  const manager = await prisma.user.upsert({
    where: { email: 'manager@crm.local' },
    update: {},
    create: {
      email: 'manager@crm.local',
      passwordHash,
      name: 'Manager User',
      role: 'MANAGER',
      organizationId: defaultOrg.id,
    },
  });

  const agent = await prisma.user.upsert({
    where: { email: 'agent@crm.local' },
    update: {},
    create: {
      email: 'agent@crm.local',
      passwordHash,
      name: 'Agent User',
      role: 'AGENT',
      organizationId: defaultOrg.id,
    },
  });

  console.log('✅ Users created');

  // Create tags
  const tags = await Promise.all([
    prisma.tag.upsert({ where: { name: 'VIP' }, update: {}, create: { name: 'VIP', color: '#EF4444' } }),
    prisma.tag.upsert({ where: { name: 'Nuevo' }, update: {}, create: { name: 'Nuevo', color: '#3B82F6' } }),
    prisma.tag.upsert({ where: { name: 'Hot Lead' }, update: {}, create: { name: 'Hot Lead', color: '#F59E0B' } }),
    prisma.tag.upsert({ where: { name: 'Cliente' }, update: {}, create: { name: 'Cliente', color: '#10B981' } }),
    prisma.tag.upsert({ where: { name: 'Follow-up' }, update: {}, create: { name: 'Follow-up', color: '#8B5CF6' } }),
  ]);

  console.log('✅ Tags created');

  // Create default pipeline
  const pipeline = await prisma.pipeline.upsert({
    where: { id: 'default-pipeline' },
    update: {},
    create: {
      id: 'default-pipeline',
      name: 'Pipeline de Ventas Principal',
      description: 'Pipeline estándar para el proceso de ventas',
      isDefault: true,
      ownerId: admin.id,
    },
  });

  // Create stages
  const stages = await Promise.all([
    prisma.stage.upsert({
      where: { pipelineId_order: { pipelineId: pipeline.id, order: 1 } },
      update: {},
      create: { pipelineId: pipeline.id, name: 'Nuevo Lead', order: 1, color: '#3B82F6', probability: 10 },
    }),
    prisma.stage.upsert({
      where: { pipelineId_order: { pipelineId: pipeline.id, order: 2 } },
      update: {},
      create: { pipelineId: pipeline.id, name: 'Contactado', order: 2, color: '#8B5CF6', probability: 25 },
    }),
    prisma.stage.upsert({
      where: { pipelineId_order: { pipelineId: pipeline.id, order: 3 } },
      update: {},
      create: { pipelineId: pipeline.id, name: 'Calificado', order: 3, color: '#F59E0B', probability: 50 },
    }),
    prisma.stage.upsert({
      where: { pipelineId_order: { pipelineId: pipeline.id, order: 4 } },
      update: {},
      create: { pipelineId: pipeline.id, name: 'Propuesta', order: 4, color: '#06B6D4', probability: 75 },
    }),
    prisma.stage.upsert({
      where: { pipelineId_order: { pipelineId: pipeline.id, order: 5 } },
      update: {},
      create: { pipelineId: pipeline.id, name: 'Negociación', order: 5, color: '#F97316', probability: 90 },
    }),
    prisma.stage.upsert({
      where: { pipelineId_order: { pipelineId: pipeline.id, order: 6 } },
      update: {},
      create: { pipelineId: pipeline.id, name: 'Ganado', order: 6, color: '#10B981', probability: 100, isClosed: true, isWon: true },
    }),
    prisma.stage.upsert({
      where: { pipelineId_order: { pipelineId: pipeline.id, order: 7 } },
      update: {},
      create: { pipelineId: pipeline.id, name: 'Perdido', order: 7, color: '#EF4444', probability: 0, isClosed: true, isWon: false },
    }),
  ]);

  console.log('✅ Pipeline and stages created');

  // Create sample contacts
  const contacts = await Promise.all([
    prisma.contact.upsert({
      where: { id: 'contact-1' },
      update: {},
      create: {
        id: 'contact-1',
        firstName: 'Juan',
        lastName: 'Pérez',
        email: 'juan.perez@empresa.com',
        phone: '+525512345678',
        whatsappId: '525512345678',
        company: 'TechCorp SA',
        position: 'CTO',
        source: 'WHATSAPP',
        status: 'QUALIFIED',
        ownerId: admin.id,
        assigneeId: agent.id,
        tags: { connect: tags.slice(0, 2).map(t => ({ id: t.id })) },
      },
    }),
    prisma.contact.upsert({
      where: { id: 'contact-2' },
      update: {},
      create: {
        id: 'contact-2',
        firstName: 'María',
        lastName: 'González',
        email: 'maria.gonzalez@startup.io',
        phone: '+525587654321',
        instagramId: 'maria_gonzalez_ig',
        company: 'StartupIO',
        position: 'CEO',
        source: 'INSTAGRAM',
        status: 'PROSPECT',
        ownerId: manager.id,
        assigneeId: agent.id,
        tags: { connect: [{ id: tags[1].id }, { id: tags[2].id }] },
      },
    }),
    prisma.contact.upsert({
      where: { id: 'contact-3' },
      update: {},
      create: {
        id: 'contact-3',
        firstName: 'Carlos',
        lastName: 'Rodríguez',
        email: 'carlos.rodriguez@bigcorp.com',
        phone: '+525598765432',
        company: 'BigCorp Industries',
        position: 'Director de Compras',
        source: 'REFERRAL',
        status: 'CUSTOMER',
        ownerId: admin.id,
        tags: { connect: [{ id: tags[3].id }] },
      },
    }),
  ]);

  console.log('✅ Contacts created');

  // Create pipeline entries
  const firstStage = stages.find(s => s.order === 1);
  const thirdStage = stages.find(s => s.order === 3);
  const sixthStage = stages.find(s => s.order === 6);

  await Promise.all([
    prisma.pipelineEntry.upsert({
      where: { pipelineId_contactId: { pipelineId: pipeline.id, contactId: contacts[0].id } },
      update: {},
      create: {
        pipelineId: pipeline.id,
        stageId: thirdStage.id,
        contactId: contacts[0].id,
        value: 150000,
        expectedCloseDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      },
    }),
    prisma.pipelineEntry.upsert({
      where: { pipelineId_contactId: { pipelineId: pipeline.id, contactId: contacts[1].id } },
      update: {},
      create: {
        pipelineId: pipeline.id,
        stageId: firstStage.id,
        contactId: contacts[1].id,
        value: 50000,
        expectedCloseDate: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
      },
    }),
    prisma.pipelineEntry.upsert({
      where: { pipelineId_contactId: { pipelineId: pipeline.id, contactId: contacts[2].id } },
      update: {},
      create: {
        pipelineId: pipeline.id,
        stageId: sixthStage.id,
        contactId: contacts[2].id,
        value: 300000,
      },
    }),
  ]);

  console.log('✅ Pipeline entries created');

  // Create sample conversations
  const conversations = await Promise.all([
    prisma.conversation.create({
      data: {
        channel: 'WHATSAPP',
        externalId: 'wa_conv_1',
        subject: 'Consulta sobre precios',
        status: 'OPEN',
        priority: 'HIGH',
        contactId: contacts[0].id,
        assigneeId: agent.id,
        lastMessageAt: new Date(),
      },
    }),
    prisma.conversation.create({
      data: {
        channel: 'INSTAGRAM',
        externalId: 'ig_conv_1',
        subject: 'Demo del producto',
        status: 'PENDING',
        priority: 'NORMAL',
        contactId: contacts[1].id,
        assigneeId: agent.id,
        lastMessageAt: new Date(Date.now() - 2 * 60 * 60 * 1000),
      },
    }),
  ]);

  console.log('✅ Conversations created');

  // Create sample messages
  await Promise.all([
    prisma.message.create({
      data: {
        conversationId: conversations[0].id,
        direction: 'INBOUND',
        type: 'TEXT',
        content: 'Hola, me interesa conocer sus precios para 50 usuarios',
        status: 'READ',
        externalId: 'wa_msg_1',
        sentAt: new Date(Date.now() - 10 * 60 * 1000),
        deliveredAt: new Date(Date.now() - 9 * 60 * 1000),
        readAt: new Date(Date.now() - 8 * 60 * 1000),
      },
    }),
    prisma.message.create({
      data: {
        conversationId: conversations[0].id,
        senderId: agent.id,
        direction: 'OUTBOUND',
        type: 'TEXT',
        content: 'Hola Juan, gracias por contactarnos. Para 50 usuarios tenemos planes desde $29/usuario/mes.',
        status: 'DELIVERED',
        externalId: 'wa_msg_2',
        sentAt: new Date(Date.now() - 5 * 60 * 1000),
        deliveredAt: new Date(Date.now() - 4 * 60 * 1000),
      },
    }),
    prisma.message.create({
      data: {
        conversationId: conversations[1].id,
        direction: 'INBOUND',
        type: 'TEXT',
        content: 'Vi su anuncio en Instagram y me gustaría agendar una demo',
        status: 'READ',
        externalId: 'ig_msg_1',
        sentAt: new Date(Date.now() - 2 * 60 * 60 * 1000),
        deliveredAt: new Date(Date.now() - 2 * 60 * 60 * 1000),
        readAt: new Date(Date.now() - 2 * 60 * 60 * 1000),
      },
    }),
  ]);

  console.log('✅ Messages created');

  // Create sample activities
  await Promise.all([
    prisma.activity.create({
      data: {
        type: 'WHATSAPP_MESSAGE',
        subject: 'Mensaje de WhatsApp recibido',
        description: 'Consulta sobre precios para 50 usuarios',
        contactId: contacts[0].id,
        conversationId: conversations[0].id,
        userId: agent.id,
        dueAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      },
    }),
    prisma.activity.create({
      data: {
        type: 'TASK',
        subject: 'Enviar propuesta comercial',
        description: 'Preparar y enviar propuesta para TechCorp',
        contactId: contacts[0].id,
        userId: agent.id,
        dueAt: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000),
      },
    }),
    prisma.activity.create({
      data: {
        type: 'MEETING',
        subject: 'Demo producto para StartupIO',
        description: 'Demo de 30 min con María González',
        contactId: contacts[1].id,
        conversationId: conversations[1].id,
        userId: agent.id,
        dueAt: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000),
      },
    }),
  ]);

  console.log('✅ Activities created');

  console.log('🎉 Seeding completed!');
}

main()
  .catch((e) => {
    console.error('❌ Seeding failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
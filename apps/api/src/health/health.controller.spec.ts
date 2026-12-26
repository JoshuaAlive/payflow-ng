import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { HealthController } from './health.controller';

describe('HealthController', () => {
  let controller: HealthController;
  let prismaService: { isHealthy: jest.Mock };

  beforeEach(async () => {
    prismaService = { isHealthy: jest.fn() };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [HealthController],
      providers: [{ provide: PrismaService, useValue: prismaService }],
    }).compile();

    controller = module.get<HealthController>(HealthController);
  });

  it('returns ok when database is healthy', async () => {
    prismaService.isHealthy.mockResolvedValue(true);

    const result = await controller.check();

    expect(result.status).toBe('ok');
    expect(result.service).toBe('payflow-api');
    expect(result.dependencies.database).toBe('up');
  });

  it('returns degraded when database is unreachable', async () => {
    prismaService.isHealthy.mockResolvedValue(false);

    const result = await controller.check();

    expect(result.status).toBe('degraded');
    expect(result.dependencies.database).toBe('down');
  });
});
